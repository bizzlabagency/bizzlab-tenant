import mongoose, { type Types } from 'mongoose';

import {
  scopedPropertyFilter,
} from '../middleware/property-scope.js';
import type { WorkspaceContext } from '../middleware/workspace.js';
import {
  Property,
  type PropertyDocument,
  type PropertyFields,
} from '../models/property.js';
import type {
  CreatePropertyBody,
  UpdatePropertyBody,
} from '../schemas/property.js';
import { AppError } from '../utils/app-error.js';
import { diffChanges, recordAudit } from './audit.js';
import { assertCanCreatePropertyInSession } from './plan-enforcement.js';

const AUDIT_FIELDS = [
  'name',
  'code',
  'address',
  'phone',
  'timezone',
  'currency',
  'settings',
  'isActive',
] as const;

const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

export function toPublicProperty(
  doc: (PropertyFields & { _id: Types.ObjectId }) | PropertyDocument,
) {
  return {
    id: doc._id.toString(),
    workspaceId: doc.workspaceId.toString(),
    name: doc.name,
    code: doc.code,
    address: doc.address,
    phone: doc.phone,
    timezone: doc.timezone,
    currency: doc.currency,
    settings: {
      defaultCheckInTime: doc.settings?.defaultCheckInTime ?? '14:00',
      defaultCheckOutTime: doc.settings?.defaultCheckOutTime ?? '12:00',
      lateCheckoutGraceMinutes: doc.settings?.lateCheckoutGraceMinutes ?? 30,
      defaultTurnoverBufferMinutes:
        doc.settings?.defaultTurnoverBufferMinutes ?? 0,
      allowStaffCheckOutWithDebt:
        doc.settings?.allowStaffCheckOutWithDebt ?? true,
    },
    isActive: doc.isActive,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export async function listProperties(
  workspace: WorkspaceContext,
  options: { activeOnly?: boolean } = {},
) {
  const filter: Record<string, unknown> = {
    ...scopedPropertyFilter(workspace),
  };
  if (options.activeOnly) {
    filter.isActive = true;
  }

  const docs = await Property.find(filter).sort({ createdAt: 1 }).lean();
  return docs.map(toPublicProperty);
}

export async function getProperty(workspaceId: string, propertyId: string) {
  const doc = await Property.findOne({ _id: propertyId, workspaceId }).lean();
  if (!doc) throw notFound();
  return toPublicProperty(doc);
}

export async function createProperty(input: {
  workspaceId: string;
  actorId: string;
  body: CreatePropertyBody;
}) {
  const { workspaceId, actorId, body } = input;
  let created: PropertyDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    await assertCanCreatePropertyInSession(workspaceId, session);

    const [doc] = await Property.create(
      [
        {
          workspaceId,
          name: body.name,
          code: body.code,
          address: body.address ?? '',
          phone: body.phone ?? '',
          timezone: body.timezone ?? 'Asia/Jakarta',
          currency: body.currency ?? 'IDR',
          settings: {
            defaultCheckInTime: body.settings?.defaultCheckInTime ?? '14:00',
            defaultCheckOutTime: body.settings?.defaultCheckOutTime ?? '12:00',
            lateCheckoutGraceMinutes:
              body.settings?.lateCheckoutGraceMinutes ?? 30,
            defaultTurnoverBufferMinutes:
              body.settings?.defaultTurnoverBufferMinutes ?? 0,
            allowStaffCheckOutWithDebt:
              body.settings?.allowStaffCheckOutWithDebt ?? true,
          },
        },
      ],
      { session },
    );
    created = doc;

    await recordAudit(
      {
        workspaceId,
        actorId,
        action: 'property.created',
        entityType: 'property',
        entityId: doc._id,
        changes: diffChanges(null, doc.toObject(), AUDIT_FIELDS),
      },
      session,
    );
  });

  return toPublicProperty(created!);
}

export async function updateProperty(input: {
  workspaceId: string;
  propertyId: string;
  actorId: string;
  body: UpdatePropertyBody;
}) {
  const { workspaceId, propertyId, actorId, body } = input;
  let updated: PropertyDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await Property.findOne({ _id: propertyId, workspaceId }).session(
      session,
    );
    if (!doc) throw notFound();

    const before = doc.toObject();

    if (body.name !== undefined) doc.name = body.name;
    if (body.code !== undefined) doc.code = body.code;
    if (body.address !== undefined) doc.address = body.address;
    if (body.phone !== undefined) doc.phone = body.phone;
    if (body.timezone !== undefined) doc.timezone = body.timezone;
    if (body.isActive !== undefined) doc.isActive = body.isActive;
    if (body.settings) {
      if (body.settings.defaultCheckInTime !== undefined) {
        doc.settings.defaultCheckInTime = body.settings.defaultCheckInTime;
      }
      if (body.settings.defaultCheckOutTime !== undefined) {
        doc.settings.defaultCheckOutTime = body.settings.defaultCheckOutTime;
      }
      if (body.settings.lateCheckoutGraceMinutes !== undefined) {
        doc.settings.lateCheckoutGraceMinutes =
          body.settings.lateCheckoutGraceMinutes;
      }
      if (body.settings.defaultTurnoverBufferMinutes !== undefined) {
        doc.settings.defaultTurnoverBufferMinutes =
          body.settings.defaultTurnoverBufferMinutes;
      }
      if (body.settings.allowStaffCheckOutWithDebt !== undefined) {
        doc.settings.allowStaffCheckOutWithDebt =
          body.settings.allowStaffCheckOutWithDebt;
      }
    }

    await doc.save({ session });
    updated = doc;

    const changes = diffChanges(before, doc.toObject(), AUDIT_FIELDS);
    if (Object.keys(changes).length > 0) {
      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'property.updated',
          entityType: 'property',
          entityId: doc._id,
          changes,
        },
        session,
      );
    }
  });

  return toPublicProperty(updated!);
}
