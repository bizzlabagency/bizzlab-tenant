import mongoose, { type ClientSession, type Types } from 'mongoose';

import type { WorkspaceContext } from '../middleware/workspace.js';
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
import {
  StockMovement,
  type StockMovementDocument,
  type StockMovementFields,
} from '../models/stock-movement.js';
import type {
  CreateCatalogItemBody,
  CreateRatePlanBody,
  UpdateCatalogItemBody,
  UpdateRatePlanBody,
} from '../schemas/catalog.js';
import type { StockAdjustmentBody } from '../schemas/release2.js';
import { AppError } from '../utils/app-error.js';
import { diffChanges, recordAudit } from './audit.js';
import { createExpenseInSession, toPublicExpense } from './expenses.js';
import { assertWorkspaceFeature } from './plan-enforcement.js';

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
  'costPrice',
  'unitLabel',
  'description',
  'trackStock',
  'stockQuantity',
  'lowStockThreshold',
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
  const trackStock = Boolean(doc.trackStock);
  const stockQuantity = doc.stockQuantity ?? 0;
  const lowStockThreshold = doc.lowStockThreshold ?? 5;
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    name: doc.name,
    category: doc.category,
    unitPrice: doc.unitPrice,
    costPrice: doc.costPrice ?? 0,
    unitLabel: doc.unitLabel,
    description: doc.description,
    trackStock,
    stockQuantity,
    lowStockThreshold,
    isLowStock: trackStock && stockQuantity <= lowStockThreshold,
    isActive: doc.isActive,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export function toPublicStockMovement(
  doc: (StockMovementFields & { _id: Types.ObjectId }) | StockMovementDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    catalogItemId: doc.catalogItemId.toString(),
    movementType: doc.movementType,
    quantityDelta: doc.quantityDelta,
    stockAfter: doc.stockAfter,
    unitCostSnapshot: doc.unitCostSnapshot,
    linkedLedgerEntryId: doc.linkedLedgerEntryId
      ? doc.linkedLedgerEntryId.toString()
      : null,
    linkedExpenseId: doc.linkedExpenseId ? doc.linkedExpenseId.toString() : null,
    notes: doc.notes,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt ?? null,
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
    const trackStock = body.trackStock ?? false;
    const stockQuantity = trackStock ? (body.stockQuantity ?? 0) : 0;
    const costPrice = body.costPrice ?? 0;

    if (trackStock) {
      await assertWorkspaceFeature(workspaceId, 'stock_tracking', session);
    }
    const [doc] = await CatalogItem.create(
      [
        {
          workspaceId,
          propertyId,
          name: body.name,
          category: body.category,
          unitPrice: body.unitPrice,
          costPrice,
          unitLabel: body.unitLabel ?? 'pcs',
          description: body.description ?? '',
          trackStock,
          stockQuantity,
          lowStockThreshold: body.lowStockThreshold ?? 5,
        },
      ],
      { session },
    );
    created = doc;

    if (trackStock && stockQuantity > 0) {
      await StockMovement.create(
        [
          {
            workspaceId,
            propertyId,
            catalogItemId: doc._id,
            movementType: 'RESTOCK',
            quantityDelta: stockQuantity,
            stockAfter: stockQuantity,
            unitCostSnapshot: costPrice,
            linkedLedgerEntryId: null,
            linkedExpenseId: null,
            notes: 'Stok awal item katalog',
            createdBy: new mongoose.Types.ObjectId(actorId),
          },
        ],
        { session },
      );
    }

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
    if (body.costPrice !== undefined) doc.costPrice = body.costPrice;
    if (body.unitLabel !== undefined) doc.unitLabel = body.unitLabel;
    if (body.description !== undefined) doc.description = body.description;
    if (body.trackStock === true && !doc.trackStock) {
      await assertWorkspaceFeature(workspaceId, 'stock_tracking', session);
    }
    if (body.trackStock !== undefined) doc.trackStock = body.trackStock;
    if (body.lowStockThreshold !== undefined) {
      doc.lowStockThreshold = body.lowStockThreshold;
    }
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

export async function adjustCatalogStock(input: {
  workspace: WorkspaceContext;
  propertyId: string;
  catalogItemId: string;
  actorId: string;
  body: StockAdjustmentBody;
}) {
  const { workspace, propertyId, catalogItemId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(catalogItemId)) throw notFound();
  await assertWorkspaceFeature(workspace.id, 'stock_tracking');

  if (
    (body.movementType === 'ADJUSTMENT' || body.quantityDelta < 0) &&
    workspace.role !== 'owner' &&
    workspace.role !== 'admin'
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Penyesuaian stok (opname/pengurangan) hanya diizinkan untuk Owner atau Admin',
    );
  }

  if (body.movementType === 'RESTOCK' && body.quantityDelta < 0) {
    throw new AppError(
      400,
      'INVALID_RESTOCK_QUANTITY',
      'Restock harus memiliki jumlah penambahan stok positif',
    );
  }

  let updatedItem: CatalogItemDocument | null = null;
  let createdMovement: StockMovementDocument | null = null;
  let linkedExpensePublic: ReturnType<typeof toPublicExpense> | null = null;

  await mongoose.connection.transaction(async (session) => {
    const item = await CatalogItem.findOne({
      _id: catalogItemId,
      workspaceId: workspace.id,
      propertyId,
    }).session(session);
    if (!item) throw notFound();

    if (!item.trackStock) {
      throw new AppError(
        400,
        'STOCK_TRACKING_DISABLED',
        'Aktifkan pelacakan stok (trackStock) pada item ini terlebih dahulu',
      );
    }

    const stockBefore = item.stockQuantity;
    const stockAfter = stockBefore + body.quantityDelta;
    if (stockAfter < 0) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `Stok ${item.name} tidak mencukupi (tersedia: ${stockBefore} ${item.unitLabel})`,
      );
    }

    const unitCost = body.unitCost ?? item.costPrice ?? 0;
    if (body.unitCost !== undefined) {
      item.costPrice = body.unitCost;
    }
    item.stockQuantity = stockAfter;
    await item.save({ session });
    updatedItem = item;

    let linkedExpenseId: Types.ObjectId | null = null;
    if (body.movementType === 'RESTOCK' && body.recordAsExpense) {
      const totalCost = unitCost * body.quantityDelta;
      if (totalCost < 1) {
        throw new AppError(
          400,
          'INVALID_EXPENSE_COST',
          'Isi harga beli (unitCost) > Rp 0 untuk otomatis mencatat pengeluaran belanja stok',
        );
      }

      const exp = await createExpenseInSession({
        workspaceId: workspace.id,
        propertyId: item.propertyId,
        actorId,
        category: 'RESTOCK_INVENTORY',
        description: `Restock ${item.name} (+${body.quantityDelta} ${item.unitLabel})`,
        amount: totalCost,
        method: body.expenseMethod ?? 'CASH',
        expenseDate: new Date(),
        vendor: body.vendor ?? '',
        notes: body.notes ?? '',
        session,
      });
      linkedExpenseId = exp._id;
      linkedExpensePublic = toPublicExpense(exp);
    }

    const [movement] = await StockMovement.create(
      [
        {
          workspaceId: workspace.id,
          propertyId: item.propertyId,
          catalogItemId: item._id,
          movementType: body.movementType,
          quantityDelta: body.quantityDelta,
          stockAfter,
          unitCostSnapshot: unitCost,
          linkedLedgerEntryId: null,
          linkedExpenseId,
          notes: body.notes ?? '',
          createdBy: new mongoose.Types.ObjectId(actorId),
        },
      ],
      { session },
    );
    createdMovement = movement;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'catalog_item.stock_adjusted',
        entityType: 'catalog_item',
        entityId: item._id,
        changes: {
          stockQuantity: { before: stockBefore, after: stockAfter },
        },
        metadata: {
          propertyId,
          movementType: body.movementType,
          quantityDelta: body.quantityDelta,
          linkedExpenseId: linkedExpenseId ? linkedExpenseId.toString() : null,
        },
      },
      session,
    );
  });

  return {
    item: toPublicCatalogItem(updatedItem!),
    movement: toPublicStockMovement(createdMovement!),
    expense: linkedExpensePublic,
  };
}

export async function listStockMovements(
  workspaceId: string,
  propertyId: string,
  catalogItemId: string,
  limit = 50,
) {
  if (!OBJECT_ID_RE.test(catalogItemId)) throw notFound();
  const exists = await CatalogItem.exists({
    _id: catalogItemId,
    workspaceId,
    propertyId,
  });
  if (!exists) throw notFound();

  const docs = await StockMovement.find({
    workspaceId,
    propertyId,
    catalogItemId,
  })
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 200))
    .lean();

  return docs.map(toPublicStockMovement);
}
