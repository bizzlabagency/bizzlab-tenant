import mongoose, { type Types } from 'mongoose';

import {
  Tenant,
  type AccountStatus,
  type TenantDocument,
  type TenantFields,
  type TenantStatus,
} from '../models/tenant.js';
import type { CreateTenantBody, UpdateTenantBody } from '../schemas/tenant.js';
import { AppError } from '../utils/app-error.js';
import { diffChanges, recordAudit } from './audit.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

const AUDIT_FIELDS = [
  'displayName',
  'phone',
  'email',
  'notes',
  'tags',
  'status',
] as const;

export function toPublicTenant(
  doc: (TenantFields & { _id: Types.ObjectId }) | TenantDocument,
) {
  return {
    id: doc._id.toString(),
    workspaceId: doc.workspaceId.toString(),
    displayName: doc.displayName,
    phone: doc.phone,
    email: doc.email,
    notes: doc.notes,
    tags: doc.tags,
    status: doc.status,
    hasPrivateProfile: Boolean(doc.hasPrivateProfile),
    balanceSummary: {
      totalRoomRental: doc.balanceSummary?.totalRoomRental ?? 0,
      totalAddons: doc.balanceSummary?.totalAddons ?? 0,
      totalFees: doc.balanceSummary?.totalFees ?? 0,
      totalDiscounts: doc.balanceSummary?.totalDiscounts ?? 0,
      totalCharges: doc.balanceSummary?.totalCharges ?? 0,
      totalPayments: doc.balanceSummary?.totalPayments ?? 0,
      totalRefunds: doc.balanceSummary?.totalRefunds ?? 0,
      totalTips: doc.balanceSummary?.totalTips ?? 0,
      outstandingBalance: doc.balanceSummary?.outstandingBalance ?? 0,
      creditBalance: doc.balanceSummary?.creditBalance ?? 0,
      depositHeld: doc.balanceSummary?.depositHeld ?? 0,
      accountStatus: doc.balanceSummary?.accountStatus ?? 'SETTLED',
    },
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export async function listTenants(
  workspaceId: string,
  filters: {
    search?: string;
    status?: TenantStatus;
    accountStatus?: AccountStatus;
  } = {},
) {
  const query: Record<string, unknown> = { workspaceId };
  if (filters.status) query.status = filters.status;
  if (filters.accountStatus) {
    query['balanceSummary.accountStatus'] = filters.accountStatus;
  }
  if (filters.search && filters.search.trim()) {
    const rx = new RegExp(escapeRegex(filters.search.trim()), 'i');
    query.$or = mongoose.trusted([
      { displayName: rx },
      { phone: rx },
      { email: rx },
    ]);
  }

  const docs = await Tenant.find(query).sort({ displayName: 1 }).lean();
  return docs.map(toPublicTenant);
}

export async function getTenant(workspaceId: string, tenantId: string) {
  if (!OBJECT_ID_RE.test(tenantId)) throw notFound();
  const doc = await Tenant.findOne({ _id: tenantId, workspaceId }).lean();
  if (!doc) throw notFound();
  return toPublicTenant(doc);
}

export async function createTenant(input: {
  workspaceId: string;
  actorId: string;
  body: CreateTenantBody;
}) {
  const { workspaceId, actorId, body } = input;
  let created: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const [doc] = await Tenant.create(
      [
        {
          workspaceId,
          displayName: body.displayName,
          phone: body.phone ?? '',
          email: body.email ?? '',
          notes: body.notes ?? '',
          tags: body.tags ?? [],
        },
      ],
      { session },
    );
    created = doc;

    await recordAudit(
      {
        workspaceId,
        actorId,
        action: 'tenant.created',
        entityType: 'tenant',
        entityId: doc._id,
        changes: diffChanges(null, doc.toObject(), AUDIT_FIELDS),
      },
      session,
    );
  });

  return toPublicTenant(created!);
}

export async function updateTenant(input: {
  workspaceId: string;
  tenantId: string;
  actorId: string;
  body: UpdateTenantBody;
}) {
  const { workspaceId, tenantId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

  let updated: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await Tenant.findOne({ _id: tenantId, workspaceId }).session(
      session,
    );
    if (!doc) throw notFound();

    const before = doc.toObject();
    if (body.displayName !== undefined) doc.displayName = body.displayName;
    if (body.phone !== undefined) doc.phone = body.phone;
    if (body.email !== undefined) doc.email = body.email;
    if (body.notes !== undefined) doc.notes = body.notes;
    if (body.tags !== undefined) doc.tags = body.tags;
    if (body.status !== undefined) doc.status = body.status;

    await doc.save({ session });
    updated = doc;

    const changes = diffChanges(before, doc.toObject(), AUDIT_FIELDS);
    if (Object.keys(changes).length > 0) {
      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'tenant.updated',
          entityType: 'tenant',
          entityId: doc._id,
          changes,
        },
        session,
      );
    }
  });

  return toPublicTenant(updated!);
}
