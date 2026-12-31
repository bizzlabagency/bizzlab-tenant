import mongoose, { type ClientSession, type Types } from 'mongoose';

import {
  CatalogItem,
  type CatalogCategory,
  type CatalogItemDocument,
  type CatalogItemFields,
} from '../models/catalog-item.js';
import {
  RatePlan,
  type RatePlanDocument,
  type RatePlanFields,
  type RatePlanScope,
} from '../models/rate-plan.js';
import { Room } from '../models/room.js';
import { RoomType } from '../models/room-type.js';
import type {
  CreateCatalogItemBody,
  CreateRatePlanBody,
  UpdateCatalogItemBody,
  UpdateRatePlanBody,
} from '../schemas/catalog.js';
import { AppError } from '../utils/app-error.js';
import { diffChanges, recordAudit } from './audit.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

const RATE_PLAN_AUDIT = [
  'scope',
  'targetId',
  'name',
  'description',
  'billingUnit',
  'durationValue',
  'basePrice',
  'dailyRule',
  'monthlyRule',
  'defaultCheckInTime',
  'defaultCheckOutTime',
  'lateFeePerHour',
  'isActive',
] as const;

const CATALOG_AUDIT = [
  'name',
  'category',
  'unitPrice',
  'unitLabel',
  'description',
  'isActive',
] as const;

export function toPublicRatePlan(
  doc: (RatePlanFields & { _id: Types.ObjectId }) | RatePlanDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    scope: doc.scope,
    targetId: doc.targetId ? doc.targetId.toString() : null,
    name: doc.name,
    description: doc.description,
    billingUnit: doc.billingUnit,
    durationValue: doc.durationValue,
    basePrice: doc.basePrice,
    dailyRule: doc.dailyRule,
    monthlyRule: doc.monthlyRule,
    defaultCheckInTime: doc.defaultCheckInTime ?? null,
    defaultCheckOutTime: doc.defaultCheckOutTime ?? null,
    lateFeePerHour: doc.lateFeePerHour,
    isActive: doc.isActive,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export function toPublicCatalogItem(
  doc: (CatalogItemFields & { _id: Types.ObjectId }) | CatalogItemDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    name: doc.name,
    category: doc.category,
    unitPrice: doc.unitPrice,
    unitLabel: doc.unitLabel,
    description: doc.description,
    isActive: doc.isActive,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

async function assertRatePlanTarget(
  workspaceId: string,
  propertyId: string,
  scope: RatePlanScope,
  targetId: string | null | undefined,
  session: ClientSession,
): Promise<Types.ObjectId | null> {
  if (scope === 'PROPERTY') return null;

  if (!targetId || !OBJECT_ID_RE.test(targetId)) {
    throw new AppError(400, 'INVALID_TARGET', 'Target tarif tidak valid');
  }

  if (scope === 'ROOM_TYPE') {
    const exists = await RoomType.exists({
      _id: targetId,
      workspaceId,
      propertyId,
    }).session(session);
    if (!exists) {
      throw new AppError(404, 'ROOM_TYPE_NOT_FOUND', 'Tipe kamar tidak ditemukan di properti ini');
    }
  } else if (scope === 'ROOM') {
    const exists = await Room.exists({
      _id: targetId,
      workspaceId,
      propertyId,
    }).session(session);
    if (!exists) {
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Kamar tidak ditemukan di properti ini');
    }
  }

  return new mongoose.Types.ObjectId(targetId);
}

// --- Rate Plans ---

export async function listRatePlans(
  workspaceId: string,
  propertyId: string,
  options: { roomId?: string; activeOnly?: boolean } = {},
) {
  const baseFilter: Record<string, unknown> = { workspaceId, propertyId };
  if (options.activeOnly) baseFilter.isActive = true;

  if (options.roomId) {
    if (!OBJECT_ID_RE.test(options.roomId)) throw notFound();
    const room = await Room.findOne({
      _id: options.roomId,
      workspaceId,
      propertyId,
    })
      .select('_id roomTypeId')
      .lean();

    if (!room) throw notFound();

    const orClauses: Array<Record<string, unknown>> = [
      { scope: 'PROPERTY' },
      { scope: 'ROOM', targetId: room._id },
    ];
    if (room.roomTypeId) {
      orClauses.push({ scope: 'ROOM_TYPE', targetId: room.roomTypeId });
    }

    const docs = await RatePlan.find({
      ...baseFilter,
      $or: mongoose.trusted(orClauses),
    })
      .sort({ billingUnit: 1, basePrice: 1, name: 1 })
      .lean();

    return docs.map(toPublicRatePlan);
  }

  const docs = await RatePlan.find(baseFilter)
    .sort({ billingUnit: 1, basePrice: 1, name: 1 })
    .lean();
  return docs.map(toPublicRatePlan);
}

export async function createRatePlan(input: {
  workspaceId: string;
  propertyId: string;
  actorId: string;
  body: CreateRatePlanBody;
}) {
  const { workspaceId, propertyId, actorId, body } = input;
  let created: RatePlanDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const targetId = await assertRatePlanTarget(
      workspaceId,
      propertyId,
      body.scope,
      body.targetId,
      session,
    );

    const [doc] = await RatePlan.create(
      [
        {
          workspaceId,
          propertyId,
          scope: body.scope,
          targetId,
          name: body.name,
          description: body.description ?? '',
          billingUnit: body.billingUnit,
          durationValue: body.durationValue,
          basePrice: body.basePrice,
          dailyRule: body.dailyRule ?? 'ROLLING_24H',
          monthlyRule: body.monthlyRule ?? 'CALENDAR_MONTH',
          defaultCheckInTime: body.defaultCheckInTime ?? null,
          defaultCheckOutTime: body.defaultCheckOutTime ?? null,
          lateFeePerHour: body.lateFeePerHour ?? 0,
        },
      ],
      { session },
    );
    created = doc;

    await recordAudit(
      {
        workspaceId,
        actorId,
        action: 'rate_plan.created',
        entityType: 'rate_plan',
        entityId: doc._id,
        changes: diffChanges(null, doc.toObject(), RATE_PLAN_AUDIT),
        metadata: { propertyId },
      },
      session,
    );
  });

  return toPublicRatePlan(created!);
}

export async function updateRatePlan(input: {
  workspaceId: string;
  propertyId: string;
  ratePlanId: string;
  actorId: string;
  body: UpdateRatePlanBody;
}) {
  const { workspaceId, propertyId, ratePlanId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(ratePlanId)) throw notFound();

  let updated: RatePlanDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await RatePlan.findOne({
      _id: ratePlanId,
      workspaceId,
      propertyId,
    }).session(session);
    if (!doc) throw notFound();

    const before = doc.toObject();
    if (body.name !== undefined) doc.name = body.name;
    if (body.description !== undefined) doc.description = body.description;
    if (body.durationValue !== undefined) doc.durationValue = body.durationValue;
    if (body.basePrice !== undefined) doc.basePrice = body.basePrice;
    if (body.dailyRule !== undefined) doc.dailyRule = body.dailyRule;
    if (body.monthlyRule !== undefined) doc.monthlyRule = body.monthlyRule;
    if (body.defaultCheckInTime !== undefined) {
      doc.defaultCheckInTime = body.defaultCheckInTime;
    }
    if (body.defaultCheckOutTime !== undefined) {
      doc.defaultCheckOutTime = body.defaultCheckOutTime;
    }
    if (body.lateFeePerHour !== undefined) {
      doc.lateFeePerHour = body.lateFeePerHour;
    }
    if (body.isActive !== undefined) doc.isActive = body.isActive;

    await doc.save({ session });
    updated = doc;

    const changes = diffChanges(before, doc.toObject(), RATE_PLAN_AUDIT);
    if (Object.keys(changes).length > 0) {
      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'rate_plan.updated',
          entityType: 'rate_plan',
          entityId: doc._id,
          changes,
          metadata: { propertyId },
        },
        session,
      );
    }
  });

  return toPublicRatePlan(updated!);
}

// --- Add-on Catalog Items ---

export async function listCatalogItems(
  workspaceId: string,
  propertyId: string,
  options: { category?: CatalogCategory; activeOnly?: boolean } = {},
) {
  const filter: Record<string, unknown> = { workspaceId, propertyId };
  if (options.category) filter.category = options.category;
  if (options.activeOnly) filter.isActive = true;

  const docs = await CatalogItem.find(filter)
    .sort({ category: 1, name: 1 })
    .lean();
  return docs.map(toPublicCatalogItem);
}

export async function createCatalogItem(input: {
  workspaceId: string;
  propertyId: string;
  actorId: string;
  body: CreateCatalogItemBody;
}) {
  const { workspaceId, propertyId, actorId, body } = input;
  let created: CatalogItemDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const [doc] = await CatalogItem.create(
      [
        {
          workspaceId,
          propertyId,
          name: body.name,
          category: body.category,
          unitPrice: body.unitPrice,
          unitLabel: body.unitLabel ?? 'pcs',
          description: body.description ?? '',
        },
      ],
      { session },
    );
    created = doc;

    await recordAudit(
      {
        workspaceId,
        actorId,
        action: 'catalog_item.created',
        entityType: 'catalog_item',
        entityId: doc._id,
        changes: diffChanges(null, doc.toObject(), CATALOG_AUDIT),
        metadata: { propertyId },
      },
      session,
    );
  });

  return toPublicCatalogItem(created!);
}

export async function updateCatalogItem(input: {
  workspaceId: string;
  propertyId: string;
  catalogItemId: string;
  actorId: string;
  body: UpdateCatalogItemBody;
}) {
  const { workspaceId, propertyId, catalogItemId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(catalogItemId)) throw notFound();

  let updated: CatalogItemDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await CatalogItem.findOne({
      _id: catalogItemId,
      workspaceId,
      propertyId,
    }).session(session);
    if (!doc) throw notFound();

    const before = doc.toObject();
    if (body.name !== undefined) doc.name = body.name;
    if (body.category !== undefined) doc.category = body.category;
    if (body.unitPrice !== undefined) doc.unitPrice = body.unitPrice;
    if (body.unitLabel !== undefined) doc.unitLabel = body.unitLabel;
    if (body.description !== undefined) doc.description = body.description;
    if (body.isActive !== undefined) doc.isActive = body.isActive;

    await doc.save({ session });
    updated = doc;

    const changes = diffChanges(before, doc.toObject(), CATALOG_AUDIT);
    if (Object.keys(changes).length > 0) {
      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'catalog_item.updated',
          entityType: 'catalog_item',
          entityId: doc._id,
          changes,
          metadata: { propertyId },
        },
        session,
      );
    }
  });

  return toPublicCatalogItem(updated!);
}
