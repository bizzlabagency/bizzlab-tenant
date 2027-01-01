import mongoose, { type ClientSession, type Types } from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import {
  CatalogItem,
  type CatalogItemDocument,
} from '../models/catalog-item.js';
import {
  ChargeAllocationState,
  type ChargeAllocationStateDocument,
} from '../models/charge-allocation-state.js';
import { StockMovement } from '../models/stock-movement.js';
import {
  LedgerEntry,
  type LedgerCategory,
  type LedgerDirection,
  type LedgerEntryDocument,
  type LedgerEntryFields,
  type LedgerEntryType,
  type LedgerLineItem,
} from '../models/ledger-entry.js';
import {
  Payment,
  type AllocationMode,
  type OverpaymentHandling,
  type PaymentDocument,
  type PaymentFields,
  type PaymentMethod,
} from '../models/payment.js';
import { PaymentAllocation } from '../models/payment-allocation.js';
import { Property } from '../models/property.js';
import {
  Tenant,
  type AccountStatus,
  type TenantBalanceSummary,
  type TenantDocument,
} from '../models/tenant.js';
import type {
  PostAddonChargeBody,
  PostAdjustmentBody,
  RecordPaymentBody,
  RecordRefundBody,
} from '../schemas/ledger.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';
import { nextDocumentCode } from './counter.js';
import type { createProofStorageService } from './proof-storage.js';
import { toPublicTenant } from './tenants.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

// Hook yang didaftarkan oleh Milestone 4 (RentalEngine) agar status bayar RentalTransaction
// selalu sinkron atomik di dalam transaksi yang sama dengan LedgerEngine.
export type RentalBillingSyncHook = (
  workspaceId: string,
  rentalTransactionIds: Types.ObjectId[],
  session: ClientSession,
) => Promise<void>;

let rentalBillingSyncHook: RentalBillingSyncHook | null = null;

export function registerRentalBillingSyncHook(hook: RentalBillingSyncHook): void {
  rentalBillingSyncHook = hook;
}

async function notifyRentalsChanged(
  workspaceId: string,
  rentalIds: Array<Types.ObjectId | null | undefined>,
  session: ClientSession,
): Promise<void> {
  if (!rentalBillingSyncHook) return;
  const uniqueMap = new Map<string, Types.ObjectId>();
  for (const id of rentalIds) {
    if (id) uniqueMap.set(id.toString(), id);
  }
  if (uniqueMap.size === 0) return;
  await rentalBillingSyncHook(workspaceId, Array.from(uniqueMap.values()), session);
}

export function toPublicLedgerEntry(
  doc: (LedgerEntryFields & { _id: Types.ObjectId }) | LedgerEntryDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    tenantId: doc.tenantId.toString(),
    sequenceNo: doc.sequenceNo,
    entryDate: doc.entryDate,
    entryType: doc.entryType,
    direction: doc.direction,
    category: doc.category,
    description: doc.description,
    amount: doc.amount,
    runningBalanceAfter: doc.runningBalanceAfter,
    rentalTransactionId: doc.rentalTransactionId
      ? doc.rentalTransactionId.toString()
      : null,
    segmentId: doc.segmentId ?? null,
    paymentId: doc.paymentId ? doc.paymentId.toString() : null,
    reversedEntryId: doc.reversedEntryId ? doc.reversedEntryId.toString() : null,
    lineItems: (doc.lineItems ?? []).map((li) => ({
      catalogItemId: li.catalogItemId ? li.catalogItemId.toString() : null,
      nameSnapshot: li.nameSnapshot,
      qty: li.qty,
      unitPriceSnapshot: li.unitPriceSnapshot,
      subtotal: li.subtotal,
    })),
    notes: doc.notes,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt ?? null,
  };
}

export function toPublicPayment(
  doc: (PaymentFields & { _id: Types.ObjectId }) | PaymentDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    tenantId: doc.tenantId.toString(),
    receiptCode: doc.receiptCode,
    amount: doc.amount,
    method: doc.method,
    externalRef: doc.externalRef,
    paidAt: doc.paidAt,
    allocationMode: doc.allocationMode,
    overpaymentHandling: doc.overpaymentHandling,
    overpaymentAmount: doc.overpaymentAmount,
    ledgerEntryId: doc.ledgerEntryId.toString(),
    tipLedgerEntryId: doc.tipLedgerEntryId
      ? doc.tipLedgerEntryId.toString()
      : null,
    hasProof: Boolean(doc.proofFileKey),
    proofMime: doc.proofMime ?? null,
    notes: doc.notes,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt ?? null,
  };
}

export async function assertPropertyInWorkspace(
  workspace: WorkspaceContext,
  propertyId: string,
  session: ClientSession,
): Promise<Types.ObjectId> {
  if (!OBJECT_ID_RE.test(propertyId)) throw notFound();
  const exists = await Property.exists({
    _id: propertyId,
    workspaceId: workspace.id,
  }).session(session);
  if (!exists) throw notFound();
  assertPropertyAccess(workspace, propertyId);
  return new mongoose.Types.ObjectId(propertyId);
}

/**
 * Mengunci dokumen Tenant di dalam transaksi ACID (Tenant Ledger Lock)
 * agar semua mutasi saldo, sequenceNo, dan FIFO allocation selalu terurut & bebas race condition.
 */
export async function lockTenant(
  workspaceId: string,
  tenantId: string,
  session: ClientSession,
): Promise<TenantDocument> {
  if (!OBJECT_ID_RE.test(tenantId)) throw notFound();
  const tenant = await Tenant.findOneAndUpdate(
    { _id: tenantId, workspaceId },
    { $inc: { ledgerRevision: 1 } },
    { session, returnDocument: 'after' },
  );
  if (!tenant) throw notFound();
  return tenant;
}

function getNetBalance(summary: TenantBalanceSummary): number {
  return (summary.outstandingBalance ?? 0) - (summary.creditBalance ?? 0);
}

function setNetBalance(summary: TenantBalanceSummary, net: number): void {
  summary.outstandingBalance = Math.max(0, net);
  summary.creditBalance = Math.max(0, -net);
  summary.accountStatus = (
    net > 0 ? 'OUTSTANDING' : net < 0 ? 'CREDIT_BALANCE' : 'SETTLED'
  ) as AccountStatus;
}

function applyEntryToSummary(
  summary: TenantBalanceSummary,
  entryType: LedgerEntryType,
  direction: LedgerDirection,
  amount: number,
  sign: 1 | -1 = 1,
): number {
  const delta = amount * sign;
  switch (entryType) {
    case 'RENTAL_CHARGE':
      summary.totalRoomRental += delta;
      summary.totalCharges += delta;
      break;
    case 'ADDON_CHARGE':
      summary.totalAddons += delta;
      summary.totalCharges += delta;
      break;
    case 'FEE_CHARGE':
    case 'DEBIT_ADJUSTMENT':
      summary.totalFees += delta;
      summary.totalCharges += delta;
      break;
    case 'OVERPAYMENT_TIP':
      summary.totalTips += delta;
      break;
    case 'REFUND':
      summary.totalRefunds += delta;
      break;
    case 'PAYMENT':
      summary.totalPayments += delta;
      break;
    case 'DISCOUNT':
    case 'CREDIT_ADJUSTMENT':
      summary.totalDiscounts += delta;
      break;
    case 'REVERSAL':
      break;
  }

  const netBefore = getNetBalance(summary);
  const netAfter = direction === 'DEBIT' ? netBefore + amount : netBefore - amount;
  setNetBalance(summary, netAfter);
  return netAfter;
}

function updateChargeStateStatus(state: ChargeAllocationStateDocument): void {
  if (state.status === 'VOIDED') return;
  state.remainingAmount = Math.max(0, state.originalAmount - state.paidAmount);
  if (state.paidAmount <= 0) {
    state.status = 'UNPAID';
  } else if (state.remainingAmount === 0) {
    state.status = 'PAID';
  } else {
    state.status = 'PARTIAL';
  }
}

export interface PostChargeInSessionInput {
  workspaceId: string;
  propertyId: Types.ObjectId;
  tenant: TenantDocument;
  actorId: string;
  entryType: 'RENTAL_CHARGE' | 'ADDON_CHARGE' | 'FEE_CHARGE' | 'DEBIT_ADJUSTMENT';
  category: LedgerCategory;
  description: string;
  amount: number;
  entryDate: Date;
  rentalTransactionId?: Types.ObjectId | null;
  segmentId?: string | null;
  lineItems?: LedgerLineItem[];
  notes?: string;
  session: ClientSession;
}

/**
 * Memposting tagihan (DEBIT) baru ke Client Ledger di dalam transaksi ACID.
 * Jika tenant memiliki Credit Balance (deposit saldo), otomatis memotong tagihan baru secara FIFO.
 */
export async function postChargeInSession(
  input: PostChargeInSessionInput,
): Promise<{
  entry: LedgerEntryDocument;
  chargeState: ChargeAllocationStateDocument;
  autoAppliedCredit: number;
}> {
  const {
    workspaceId,
    propertyId,
    tenant,
    actorId,
    entryType,
    category,
    description,
    amount,
    entryDate,
    rentalTransactionId = null,
    segmentId = null,
    lineItems = [],
    notes = '',
    session,
  } = input;

  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new AppError(400, 'INVALID_AMOUNT', 'Nominal tagihan harus bilangan bulat positif');
  }

  const availableCreditBefore = tenant.balanceSummary.creditBalance ?? 0;
  const sequenceNo = tenant.nextSequenceNo;
  tenant.nextSequenceNo += 1;

  const runningBalanceAfter = applyEntryToSummary(
    tenant.balanceSummary,
    entryType,
    'DEBIT',
    amount,
    1,
  );

  const [entry] = await LedgerEntry.create(
    [
      {
        workspaceId,
        propertyId,
        tenantId: tenant._id,
        sequenceNo,
        entryDate,
        entryType,
        direction: 'DEBIT',
        category,
        description,
        amount,
        runningBalanceAfter,
        rentalTransactionId,
        segmentId,
        paymentId: null,
        reversedEntryId: null,
        lineItems,
        notes,
        createdBy: actorId,
      },
    ],
    { session },
  );

  const autoAppliedCredit = Math.min(amount, availableCreditBefore);
  const remainingAmount = amount - autoAppliedCredit;
  const status =
    autoAppliedCredit === 0
      ? 'UNPAID'
      : remainingAmount === 0
        ? 'PAID'
        : 'PARTIAL';

  const [chargeState] = await ChargeAllocationState.create(
    [
      {
        workspaceId,
        propertyId,
        tenantId: tenant._id,
        ledgerEntryId: entry._id,
        rentalTransactionId,
        sequenceNo,
        chargeDate: entryDate,
        category,
        description,
        originalAmount: amount,
        paidAmount: autoAppliedCredit,
        remainingAmount,
        status,
      },
    ],
    { session },
  );

  if (autoAppliedCredit > 0) {
    await PaymentAllocation.create(
      [
        {
          workspaceId,
          tenantId: tenant._id,
          direction: 'APPLY',
          paymentId: null,
          sourceLedgerEntryId: entry._id,
          targetLedgerEntryId: entry._id,
          rentalTransactionId,
          amount: autoAppliedCredit,
        },
      ],
      { session },
    );
  }

  await tenant.save({ session });
  await notifyRentalsChanged(workspaceId, [rentalTransactionId], session);

  return { entry, chargeState, autoAppliedCredit };
}

export async function postAddonCharge(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: PostAddonChargeBody;
}) {
  const { workspace, tenantId, actorId, body } = input;
  let resultEntry: LedgerEntryDocument | null = null;
  let resultTenant: TenantDocument | null = null;
  let autoAppliedCredit = 0;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const tenant = await lockTenant(workspace.id, tenantId, session);

    const catalogIds = body.lineItems
      .map((i) => i.catalogItemId)
      .filter((id): id is string => Boolean(id));

    const catalogMap = new Map<string, CatalogItemDocument>();

    if (catalogIds.length > 0) {
      const items = await CatalogItem.find({
        _id: mongoose.trusted({
          $in: catalogIds.map((id) => new mongoose.Types.ObjectId(id)),
        }),
        workspaceId: workspace.id,
        propertyId,
        isActive: true,
      }).session(session);

      for (const item of items) {
        catalogMap.set(item._id.toString(), item);
      }
    }

    const resolvedItems: LedgerLineItem[] = [];
    const pendingStockDeductions: Array<{
      item: CatalogItemDocument;
      qty: number;
      stockAfter: number;
    }> = [];
    const touchedCatalogItems = new Map<string, CatalogItemDocument>();
    let totalAmount = 0;
    let inferredCategory: LedgerCategory = body.category ?? 'OTHER';

    for (const item of body.lineItems) {
      if (item.catalogItemId) {
        const found = catalogMap.get(item.catalogItemId);
        if (!found) {
          throw new AppError(
            404,
            'CATALOG_ITEM_NOT_FOUND',
            'Item katalog tidak ditemukan atau nonaktif di properti ini',
          );
        }
        if (found.trackStock) {
          if (found.stockQuantity < item.qty) {
            throw new AppError(
              409,
              'INSUFFICIENT_STOCK',
              `Stok ${found.name} tidak mencukupi (tersedia: ${found.stockQuantity} ${found.unitLabel}, diminta: ${item.qty})`,
            );
          }
          found.stockQuantity -= item.qty;
          touchedCatalogItems.set(found._id.toString(), found);
          pendingStockDeductions.push({
            item: found,
            qty: item.qty,
            stockAfter: found.stockQuantity,
          });
        }
        const subtotal = found.unitPrice * item.qty;
        totalAmount += subtotal;
        if (!body.category) {
          inferredCategory = found.category as LedgerCategory;
        }
        resolvedItems.push({
          catalogItemId: found._id,
          nameSnapshot: found.name,
          qty: item.qty,
          unitPriceSnapshot: found.unitPrice,
          subtotal,
        });
      } else {
        const unitPrice = item.unitPrice ?? 0;
        const subtotal = unitPrice * item.qty;
        totalAmount += subtotal;
        resolvedItems.push({
          catalogItemId: null,
          nameSnapshot: item.customName!,
          qty: item.qty,
          unitPriceSnapshot: unitPrice,
          subtotal,
        });
      }
    }

    if (totalAmount < 1) {
      throw new AppError(400, 'INVALID_AMOUNT', 'Total belanja add-on harus lebih dari Rp 0');
    }

    const description =
      body.description ??
      resolvedItems.map((li) => `${li.nameSnapshot} x${li.qty}`).join(', ').slice(0, 300);

    const entryDate = body.entryDate ? new Date(body.entryDate) : new Date();
    const rentalTransactionId = body.rentalTransactionId
      ? new mongoose.Types.ObjectId(body.rentalTransactionId)
      : null;

    const posted = await postChargeInSession({
      workspaceId: workspace.id,
      propertyId,
      tenant,
      actorId,
      entryType: 'ADDON_CHARGE',
      category: inferredCategory,
      description,
      amount: totalAmount,
      entryDate,
      rentalTransactionId,
      lineItems: resolvedItems,
      notes: body.notes ?? '',
      session,
    });

    if (touchedCatalogItems.size > 0) {
      for (const catItem of touchedCatalogItems.values()) {
        await catItem.save({ session });
      }
      await StockMovement.create(
        pendingStockDeductions.map((d) => ({
          workspaceId: workspace.id,
          propertyId,
          catalogItemId: d.item._id,
          movementType: 'SALE_DEDUCTION',
          quantityDelta: -d.qty,
          stockAfter: d.stockAfter,
          unitCostSnapshot: d.item.costPrice ?? 0,
          linkedLedgerEntryId: posted.entry._id,
          linkedExpenseId: null,
          notes: `Penjualan add-on (${tenant.displayName})`,
          createdBy: new mongoose.Types.ObjectId(actorId),
        })),
        { session, ordered: true },
      );
    }

    resultEntry = posted.entry;
    resultTenant = tenant;
    autoAppliedCredit = posted.autoAppliedCredit;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'ledger.addon_charged',
        entityType: 'ledger_entry',
        entityId: posted.entry._id,
        changes: {
          amount: { before: null, after: totalAmount },
          category: { before: null, after: inferredCategory },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          propertyId: propertyId.toString(),
          itemCount: resolvedItems.length,
          autoAppliedCredit,
        },
      },
      session,
    );
  });

  return {
    entry: toPublicLedgerEntry(resultEntry!),
    tenant: toPublicTenant(resultTenant!),
    autoAppliedCredit,
  };
}

export async function postAdjustment(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: PostAdjustmentBody;
}) {
  const { workspace, tenantId, actorId, body } = input;
  let resultEntry: LedgerEntryDocument | null = null;
  let resultTenant: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const tenant = await lockTenant(workspace.id, tenantId, session);
    const entryDate = body.entryDate ? new Date(body.entryDate) : new Date();
    const rentalTransactionId = body.rentalTransactionId
      ? new mongoose.Types.ObjectId(body.rentalTransactionId)
      : null;

    if (
      body.entryType === 'FEE_CHARGE' ||
      body.entryType === 'DEBIT_ADJUSTMENT'
    ) {
      const category: LedgerCategory =
        body.category ??
        (body.entryType === 'FEE_CHARGE' ? 'ADDITIONAL_CHARGE' : 'ADJUSTMENT');
      const posted = await postChargeInSession({
        workspaceId: workspace.id,
        propertyId,
        tenant,
        actorId,
        entryType: body.entryType,
        category,
        description: body.description,
        amount: body.amount,
        entryDate,
        rentalTransactionId,
        notes: body.notes ?? '',
        session,
      });
      resultEntry = posted.entry;
    } else {
      // CREDIT: DISCOUNT atau CREDIT_ADJUSTMENT
      const category: LedgerCategory =
        body.category ??
        (body.entryType === 'DISCOUNT' ? 'DISCOUNT' : 'ADJUSTMENT');
      const sequenceNo = tenant.nextSequenceNo;
      tenant.nextSequenceNo += 1;
      const runningBalanceAfter = applyEntryToSummary(
        tenant.balanceSummary,
        body.entryType,
        'CREDIT',
        body.amount,
        1,
      );

      const [entry] = await LedgerEntry.create(
        [
          {
            workspaceId: workspace.id,
            propertyId,
            tenantId: tenant._id,
            sequenceNo,
            entryDate,
            entryType: body.entryType,
            direction: 'CREDIT',
            category,
            description: body.description,
            amount: body.amount,
            runningBalanceAfter,
            rentalTransactionId,
            segmentId: null,
            paymentId: null,
            reversedEntryId: null,
            lineItems: [],
            notes: body.notes ?? '',
            createdBy: actorId,
          },
        ],
        { session },
      );
      resultEntry = entry;

      // Alokasikan diskon/credit ke target charge (jika disebutkan) atau FIFO tertua
      let remainingCredit = body.amount;
      const touchedRentals: Array<Types.ObjectId | null> = [];

      const targets = body.targetLedgerEntryId
        ? await ChargeAllocationState.find({
            workspaceId: workspace.id,
            tenantId: tenant._id,
            ledgerEntryId: body.targetLedgerEntryId,
            status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
          }).session(session)
        : await ChargeAllocationState.find({
            workspaceId: workspace.id,
            tenantId: tenant._id,
            status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
          })
            .sort({ chargeDate: 1, sequenceNo: 1 })
            .session(session);

      for (const state of targets) {
        if (remainingCredit <= 0) break;
        const alloc = Math.min(remainingCredit, state.remainingAmount);
        if (alloc <= 0) continue;

        state.paidAmount += alloc;
        updateChargeStateStatus(state);
        await state.save({ session });
        remainingCredit -= alloc;
        touchedRentals.push(state.rentalTransactionId);

        await PaymentAllocation.create(
          [
            {
              workspaceId: workspace.id,
              tenantId: tenant._id,
              direction: 'APPLY',
              paymentId: null,
              sourceLedgerEntryId: entry._id,
              targetLedgerEntryId: state.ledgerEntryId,
              rentalTransactionId: state.rentalTransactionId,
              amount: alloc,
            },
          ],
          { session },
        );
      }

      await tenant.save({ session });
      await notifyRentalsChanged(workspace.id, touchedRentals, session);
    }

    resultTenant = tenant;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: `ledger.${body.entryType.toLowerCase()}`,
        entityType: 'ledger_entry',
        entityId: resultEntry!._id,
        changes: {
          entryType: { before: null, after: body.entryType },
          amount: { before: null, after: body.amount },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          propertyId: propertyId.toString(),
        },
      },
      session,
    );
  });

  return {
    entry: toPublicLedgerEntry(resultEntry!),
    tenant: toPublicTenant(resultTenant!),
  };
}

export interface RecordPaymentInSessionInput {
  workspaceId: string;
  propertyId: Types.ObjectId;
  tenant: TenantDocument;
  actorId: string;
  paymentId?: Types.ObjectId;
  amount: number;
  method: PaymentMethod;
  externalRef?: string;
  paidAt: Date;
  allocationMode: AllocationMode;
  manualAllocations?: Array<{ targetLedgerEntryId: string; amount: number }>;
  overpaymentHandling?: 'TIP' | 'CREDIT_BALANCE';
  proofFileKey?: string | null;
  proofMime?: string | null;
  notes?: string;
  session: ClientSession;
}

export async function recordPaymentInSession(input: RecordPaymentInSessionInput) {
  const {
    workspaceId,
    propertyId,
    tenant,
    actorId,
    paymentId: providedPaymentId,
    amount,
    method,
    externalRef = '',
    paidAt,
    allocationMode,
    manualAllocations,
    overpaymentHandling,
    proofFileKey = null,
    proofMime = null,
    notes = '',
    session,
  } = input;

  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new AppError(400, 'INVALID_AMOUNT', 'Nominal pembayaran harus bilangan bulat positif');
  }

  // 1. Tentukan rencana alokasi (AUTO_FIFO atau MANUAL)
  const allocationsPlan: Array<{
    state: ChargeAllocationStateDocument;
    amount: number;
  }> = [];
  let remainingPayment = amount;

  if (allocationMode === 'AUTO_FIFO') {
    const openCharges = await ChargeAllocationState.find({
      workspaceId,
      tenantId: tenant._id,
      status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
    })
      .sort({ chargeDate: 1, sequenceNo: 1 })
      .session(session);

    for (const state of openCharges) {
      if (remainingPayment <= 0) break;
      const alloc = Math.min(remainingPayment, state.remainingAmount);
      if (alloc > 0) {
        allocationsPlan.push({ state, amount: alloc });
        remainingPayment -= alloc;
      }
    }
  } else {
    const items = manualAllocations ?? [];
    const seen = new Set<string>();
    let totalManual = 0;

    for (const item of items) {
      if (seen.has(item.targetLedgerEntryId)) {
        throw new AppError(
          400,
          'DUPLICATE_ALLOCATION_TARGET',
          'Target tagihan manual tidak boleh duplikat',
        );
      }
      seen.add(item.targetLedgerEntryId);
      totalManual += item.amount;
    }

    if (totalManual > amount) {
      throw new AppError(
        400,
        'ALLOCATION_EXCEEDS_PAYMENT',
        'Total alokasi manual tidak boleh melebihi nominal pembayaran',
      );
    }

    const states = await ChargeAllocationState.find({
      workspaceId,
      tenantId: tenant._id,
      ledgerEntryId: mongoose.trusted({
        $in: items.map((i) => new mongoose.Types.ObjectId(i.targetLedgerEntryId)),
      }),
      status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
    }).session(session);

    const stateMap = new Map(
      states.map((s) => [s.ledgerEntryId.toString(), s]),
    );

    for (const item of items) {
      const state = stateMap.get(item.targetLedgerEntryId);
      if (!state) {
        throw new AppError(
          404,
          'CHARGE_NOT_FOUND',
          'Tagihan target tidak ditemukan atau sudah lunas/dibatalkan',
        );
      }
      if (item.amount > state.remainingAmount) {
        throw new AppError(
          400,
          'ALLOCATION_EXCEEDS_REMAINING',
          `Alokasi melebihi sisa tagihan (${state.remainingAmount})`,
        );
      }
      allocationsPlan.push({ state, amount: item.amount });
    }
    remainingPayment = amount - totalManual;
  }

  // 2. Cek kelebihan pembayaran (Overpayment Guard)
  const overpaymentAmount = remainingPayment;
  let resolvedHandling: OverpaymentHandling = 'NONE';

  if (overpaymentAmount > 0) {
    if (!overpaymentHandling) {
      throw new AppError(
        400,
        'OVERPAYMENT_HANDLING_REQUIRED',
        'Pembayaran melebihi tagihan. Pilih perlakuan kelebihan bayar: TIP atau CREDIT_BALANCE',
        { overpaymentAmount },
      );
    }
    resolvedHandling = overpaymentHandling;
  }

  // 3. Buat kode kwitansi & LedgerEntry PAYMENT (CREDIT)
  const paymentId = providedPaymentId ?? new mongoose.Types.ObjectId();
  const receiptCode = await nextDocumentCode(workspaceId, 'PAY', paidAt, session);

  const paymentSeq = tenant.nextSequenceNo;
  tenant.nextSequenceNo += 1;
  const runningAfterPayment = applyEntryToSummary(
    tenant.balanceSummary,
    'PAYMENT',
    'CREDIT',
    amount,
    1,
  );

  const [paymentEntry] = await LedgerEntry.create(
    [
      {
        workspaceId,
        propertyId,
        tenantId: tenant._id,
        sequenceNo: paymentSeq,
        entryDate: paidAt,
        entryType: 'PAYMENT',
        direction: 'CREDIT',
        category: 'PAYMENT',
        description: `Pembayaran (${method}) ${receiptCode}`,
        amount,
        runningBalanceAfter: runningAfterPayment,
        rentalTransactionId: null,
        segmentId: null,
        paymentId,
        reversedEntryId: null,
        lineItems: [],
        notes,
        createdBy: actorId,
      },
    ],
    { session },
  );

  // 4. Jika kelebihan bayar dicatat sebagai Lebih Bayar / Tip -> posting OVERPAYMENT_TIP (DEBIT)
  let tipEntry: LedgerEntryDocument | null = null;
  if (overpaymentAmount > 0 && resolvedHandling === 'TIP') {
    const tipSeq = tenant.nextSequenceNo;
    tenant.nextSequenceNo += 1;
    const runningAfterTip = applyEntryToSummary(
      tenant.balanceSummary,
      'OVERPAYMENT_TIP',
      'DEBIT',
      overpaymentAmount,
      1,
    );

    const [createdTip] = await LedgerEntry.create(
      [
        {
          workspaceId,
          propertyId,
          tenantId: tenant._id,
          sequenceNo: tipSeq,
          entryDate: paidAt,
          entryType: 'OVERPAYMENT_TIP',
          direction: 'DEBIT',
          category: 'OVERPAYMENT_TIP',
          description: `Lebih Bayar / Tip (${receiptCode})`,
          amount: overpaymentAmount,
          runningBalanceAfter: runningAfterTip,
          rentalTransactionId: null,
          segmentId: null,
          paymentId,
          reversedEntryId: null,
          lineItems: [],
          notes,
          createdBy: actorId,
        },
      ],
      { session },
    );
    tipEntry = createdTip;
  }

  // 5. Simpan dokumen Payment (immutable)
  const [paymentDoc] = await Payment.create(
    [
      {
        _id: paymentId,
        workspaceId,
        propertyId,
        tenantId: tenant._id,
        receiptCode,
        amount,
        method,
        externalRef,
        paidAt,
        allocationMode,
        overpaymentHandling: resolvedHandling,
        overpaymentAmount,
        ledgerEntryId: paymentEntry._id,
        tipLedgerEntryId: tipEntry ? tipEntry._id : null,
        proofFileKey,
        proofMime,
        notes,
        createdBy: actorId,
      },
    ],
    { session },
  );

  // 6. Simpan PaymentAllocation & perbarui ChargeAllocationState
  const touchedRentals: Array<Types.ObjectId | null> = [];
  const allocationsOut: Array<{
    targetLedgerEntryId: string;
    rentalTransactionId: string | null;
    allocatedAmount: number;
    chargeStatus: string;
  }> = [];

  for (const plan of allocationsPlan) {
    plan.state.paidAmount += plan.amount;
    updateChargeStateStatus(plan.state);
    await plan.state.save({ session });
    touchedRentals.push(plan.state.rentalTransactionId);

    await PaymentAllocation.create(
      [
        {
          workspaceId,
          tenantId: tenant._id,
          direction: 'APPLY',
          paymentId: paymentDoc._id,
          sourceLedgerEntryId: paymentEntry._id,
          targetLedgerEntryId: plan.state.ledgerEntryId,
          rentalTransactionId: plan.state.rentalTransactionId,
          amount: plan.amount,
        },
      ],
      { session },
    );

    allocationsOut.push({
      targetLedgerEntryId: plan.state.ledgerEntryId.toString(),
      rentalTransactionId: plan.state.rentalTransactionId
        ? plan.state.rentalTransactionId.toString()
        : null,
      allocatedAmount: plan.amount,
      chargeStatus: plan.state.status,
    });
  }

  await tenant.save({ session });
  await notifyRentalsChanged(workspaceId, touchedRentals, session);

  return {
    payment: paymentDoc,
    paymentEntry,
    tipEntry,
    allocations: allocationsOut,
  };
}

export async function recordPayment(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: RecordPaymentBody;
  proofStorage?: ReturnType<typeof createProofStorageService>;
}) {
  const { workspace, tenantId, actorId, body, proofStorage } = input;
  let resultPayment: PaymentDocument | null = null;
  let resultAllocations: Array<{
    targetLedgerEntryId: string;
    rentalTransactionId: string | null;
    allocatedAmount: number;
    chargeStatus: string;
  }> = [];
  let resultTenant: TenantDocument | null = null;

  const paymentId = new mongoose.Types.ObjectId();
  let savedProof: { fileKey: string; mimeType: string } | null = null;

  if (body.proofFileBase64) {
    if (!proofStorage) {
      throw new AppError(
        500,
        'PROOF_STORAGE_UNAVAILABLE',
        'Penyimpanan bukti transfer belum terkonfigurasi',
      );
    }
    savedProof = await proofStorage.saveProof({
      workspaceId: workspace.id,
      kind: 'payment_proof',
      entityId: paymentId.toString(),
      base64: body.proofFileBase64,
    });
  }

  try {
    await mongoose.connection.transaction(async (session) => {
      const propertyId = await assertPropertyInWorkspace(
        workspace,
        body.propertyId,
        session,
      );
      const tenant = await lockTenant(workspace.id, tenantId, session);
      const paidAt = body.paidAt ? new Date(body.paidAt) : new Date();

      const recorded = await recordPaymentInSession({
        workspaceId: workspace.id,
        propertyId,
        tenant,
        actorId,
        paymentId,
        amount: body.amount,
        method: body.method,
        externalRef: body.externalRef ?? '',
        paidAt,
        allocationMode: body.allocationMode,
        manualAllocations: body.manualAllocations,
        overpaymentHandling: body.overpaymentHandling,
        proofFileKey: savedProof?.fileKey ?? null,
        proofMime: savedProof?.mimeType ?? null,
        notes: body.notes ?? '',
        session,
      });

      resultPayment = recorded.payment;
      resultAllocations = recorded.allocations;
      resultTenant = tenant;

      await recordAudit(
        {
          workspaceId: workspace.id,
          actorId,
          action: 'payment.recorded',
          entityType: 'payment',
          entityId: recorded.payment._id,
          changes: {
            amount: { before: null, after: body.amount },
            method: { before: null, after: body.method },
            overpaymentHandling: {
              before: null,
              after: recorded.payment.overpaymentHandling,
            },
            overpaymentAmount: {
              before: null,
              after: recorded.payment.overpaymentAmount,
            },
            hasProof: { before: null, after: Boolean(savedProof) },
          },
          metadata: {
            tenantId: tenant._id.toString(),
            propertyId: propertyId.toString(),
            receiptCode: recorded.payment.receiptCode,
            allocationCount: recorded.allocations.length,
          },
        },
        session,
      );
    });
  } catch (err) {
    if (savedProof && proofStorage) {
      await proofStorage.cleanupProof(savedProof.fileKey);
    }
    throw err;
  }

  return {
    payment: toPublicPayment(resultPayment!),
    allocations: resultAllocations,
    tenant: toPublicTenant(resultTenant!),
  };
}

export async function getPaymentProof(input: {
  workspace: WorkspaceContext;
  paymentId: string;
  proofStorage: ReturnType<typeof createProofStorageService>;
}) {
  const { workspace, paymentId, proofStorage } = input;
  if (!OBJECT_ID_RE.test(paymentId)) throw notFound();
  const payment = await Payment.findOne({
    _id: paymentId,
    workspaceId: workspace.id,
  }).lean();
  if (!payment) throw notFound();
  assertPropertyAccess(workspace, payment.propertyId.toString());

  return proofStorage.readProof({
    workspaceId: workspace.id,
    kind: 'payment_proof',
    entityId: payment._id.toString(),
    fileKey: payment.proofFileKey,
    mimeType: payment.proofMime,
    codePrefix: payment.receiptCode,
  });
}

/**
 * Pembatalan (Void / Reversal) untuk LedgerEntry — HANYA owner/admin.
 * Tidak pernah menghapus atau mengedit baris lama; membuat entry REVERSAL baru.
 */
export async function reverseLedgerEntry(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  entryId: string;
  actorId: string;
  reason: string;
}) {
  const { workspace, tenantId, entryId, actorId, reason } = input;
  if (!OBJECT_ID_RE.test(entryId)) throw notFound();

  let reversalEntries: LedgerEntryDocument[] = [];
  let resultTenant: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const tenant = await lockTenant(workspace.id, tenantId, session);

    const original = await LedgerEntry.findOne({
      _id: entryId,
      workspaceId: workspace.id,
      tenantId: tenant._id,
    }).session(session);
    if (!original) throw notFound();

    if (original.entryType === 'REVERSAL') {
      throw new AppError(
        400,
        'CANNOT_REVERSE_REVERSAL',
        'Entry reversal tidak dapat di-reverse kembali',
      );
    }

    const alreadyReversed = await LedgerEntry.exists({
      workspaceId: workspace.id,
      reversedEntryId: original._id,
    }).session(session);
    if (alreadyReversed) {
      throw new AppError(409, 'ALREADY_REVERSED', 'Transaksi ini sudah pernah dibatalkan');
    }

    const now = new Date();
    const touchedRentals: Array<Types.ObjectId | null> = [
      original.rentalTransactionId,
    ];

    const reverseDir: LedgerDirection =
      original.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT';
    const revSeq = tenant.nextSequenceNo;
    tenant.nextSequenceNo += 1;

    const runningAfter = applyEntryToSummary(
      tenant.balanceSummary,
      original.entryType,
      reverseDir,
      original.amount,
      -1,
    );

    const [revEntry] = await LedgerEntry.create(
      [
        {
          workspaceId: workspace.id,
          propertyId: original.propertyId,
          tenantId: tenant._id,
          sequenceNo: revSeq,
          entryDate: now,
          entryType: 'REVERSAL',
          direction: reverseDir,
          category: 'REVERSAL',
          description: `Reversal #${original.sequenceNo}: ${original.description}`,
          amount: original.amount,
          runningBalanceAfter: runningAfter,
          rentalTransactionId: original.rentalTransactionId,
          segmentId: original.segmentId,
          paymentId: original.paymentId,
          reversedEntryId: original._id,
          lineItems: [],
          notes: reason,
          createdBy: actorId,
        },
      ],
      { session },
    );
    reversalEntries.push(revEntry);

    // Jika yang di-reverse adalah PAYMENT -> lepas alokasi + reverse OVERPAYMENT_TIP pasangannya
    if (original.entryType === 'PAYMENT' && original.paymentId) {
      const paymentDoc = await Payment.findOne({
        _id: original.paymentId,
        workspaceId: workspace.id,
      }).session(session);

      if (paymentDoc?.tipLedgerEntryId) {
        const tipEntry = await LedgerEntry.findById(
          paymentDoc.tipLedgerEntryId,
        ).session(session);
        if (tipEntry) {
          const tipRevSeq = tenant.nextSequenceNo;
          tenant.nextSequenceNo += 1;
          const runningAfterTipRev = applyEntryToSummary(
            tenant.balanceSummary,
            'OVERPAYMENT_TIP',
            'CREDIT',
            tipEntry.amount,
            -1,
          );
          const [tipRev] = await LedgerEntry.create(
            [
              {
                workspaceId: workspace.id,
                propertyId: tipEntry.propertyId,
                tenantId: tenant._id,
                sequenceNo: tipRevSeq,
                entryDate: now,
                entryType: 'REVERSAL',
                direction: 'CREDIT',
                category: 'REVERSAL',
                description: `Reversal Tip #${tipEntry.sequenceNo}: ${tipEntry.description}`,
                amount: tipEntry.amount,
                runningBalanceAfter: runningAfterTipRev,
                rentalTransactionId: null,
                segmentId: null,
                paymentId: paymentDoc._id,
                reversedEntryId: tipEntry._id,
                lineItems: [],
                notes: reason,
                createdBy: actorId,
              },
            ],
            { session },
          );
          reversalEntries.push(tipRev);
        }
      }

      const appliedAllocations = await PaymentAllocation.find({
        workspaceId: workspace.id,
        paymentId: original.paymentId,
        direction: 'APPLY',
      }).session(session);

      for (const alloc of appliedAllocations) {
        const state = await ChargeAllocationState.findOne({
          workspaceId: workspace.id,
          ledgerEntryId: alloc.targetLedgerEntryId,
        }).session(session);

        if (state && state.status !== 'VOIDED') {
          state.paidAmount = Math.max(0, state.paidAmount - alloc.amount);
          updateChargeStateStatus(state);
          await state.save({ session });
          touchedRentals.push(state.rentalTransactionId);
        }

        await PaymentAllocation.create(
          [
            {
              workspaceId: workspace.id,
              tenantId: tenant._id,
              direction: 'RELEASE',
              paymentId: original.paymentId,
              sourceLedgerEntryId: revEntry._id,
              targetLedgerEntryId: alloc.targetLedgerEntryId,
              rentalTransactionId: alloc.rentalTransactionId,
              amount: alloc.amount,
            },
          ],
          { session },
        );
      }
    }

    // Jika yang di-reverse adalah DEBIT CHARGE -> tandai ChargeAllocationState VOIDED
    // dan realokasi dana yang terlepas (jika sudah sempat dibayar) ke tagihan terbuka lain secara FIFO
    if (
      original.entryType === 'RENTAL_CHARGE' ||
      original.entryType === 'ADDON_CHARGE' ||
      original.entryType === 'FEE_CHARGE' ||
      original.entryType === 'DEBIT_ADJUSTMENT'
    ) {
      const state = await ChargeAllocationState.findOne({
        workspaceId: workspace.id,
        ledgerEntryId: original._id,
      }).session(session);

      if (state) {
        const freedAmount = state.paidAmount;
        state.status = 'VOIDED';
        state.paidAmount = 0;
        state.remainingAmount = 0;
        await state.save({ session });

        if (freedAmount > 0) {
          await PaymentAllocation.create(
            [
              {
                workspaceId: workspace.id,
                tenantId: tenant._id,
                direction: 'RELEASE',
                paymentId: null,
                sourceLedgerEntryId: revEntry._id,
                targetLedgerEntryId: original._id,
                rentalTransactionId: original.rentalTransactionId,
                amount: freedAmount,
              },
            ],
            { session },
          );

          // Realokasi otomatis kredit yang bebas ke tagihan terbuka tertua lainnya (FIFO)
          let toReallocate = freedAmount;
          const openCharges = await ChargeAllocationState.find({
            workspaceId: workspace.id,
            tenantId: tenant._id,
            status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
          })
            .sort({ chargeDate: 1, sequenceNo: 1 })
            .session(session);

          for (const other of openCharges) {
            if (toReallocate <= 0) break;
            const alloc = Math.min(toReallocate, other.remainingAmount);
            if (alloc <= 0) continue;
            other.paidAmount += alloc;
            updateChargeStateStatus(other);
            await other.save({ session });
            toReallocate -= alloc;
            touchedRentals.push(other.rentalTransactionId);

            await PaymentAllocation.create(
              [
                {
                  workspaceId: workspace.id,
                  tenantId: tenant._id,
                  direction: 'APPLY',
                  paymentId: null,
                  sourceLedgerEntryId: revEntry._id,
                  targetLedgerEntryId: other.ledgerEntryId,
                  rentalTransactionId: other.rentalTransactionId,
                  amount: alloc,
                },
              ],
              { session },
            );
          }
        }
      }

      // Jika membatalkan ADDON_CHARGE yang item-nya melacak stok -> kembalikan stok atomik!
      if (
        original.entryType === 'ADDON_CHARGE' &&
        original.lineItems &&
        original.lineItems.length > 0
      ) {
        for (const li of original.lineItems) {
          if (!li.catalogItemId || li.qty <= 0) continue;
          const catItem = await CatalogItem.findOne({
            _id: li.catalogItemId,
            workspaceId: workspace.id,
          }).session(session);
          if (!catItem || !catItem.trackStock) continue;

          catItem.stockQuantity += li.qty;
          await catItem.save({ session });

          await StockMovement.create(
            [
              {
                workspaceId: workspace.id,
                propertyId: catItem.propertyId,
                catalogItemId: catItem._id,
                movementType: 'REVERSAL_RESTORE',
                quantityDelta: li.qty,
                stockAfter: catItem.stockQuantity,
                unitCostSnapshot: catItem.costPrice ?? 0,
                linkedLedgerEntryId: revEntry._id,
                linkedExpenseId: null,
                notes: `Pengembalian stok dari reversal #${original.sequenceNo}: ${reason}`,
                createdBy: new mongoose.Types.ObjectId(actorId),
              },
            ],
            { session },
          );
        }
      }
    }

    await tenant.save({ session });
    await notifyRentalsChanged(workspace.id, touchedRentals, session);
    resultTenant = tenant;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'ledger.reversed',
        entityType: 'ledger_entry',
        entityId: revEntry._id,
        changes: {
          reversedEntryId: { before: null, after: original._id.toString() },
          amount: { before: original.amount, after: 0 },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          originalEntryType: original.entryType,
          reason,
        },
      },
      session,
    );
  });

  return {
    reversalEntries: reversalEntries.map(toPublicLedgerEntry),
    tenant: toPublicTenant(resultTenant!),
  };
}

export async function recordRefund(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: RecordRefundBody;
}) {
  const { workspace, tenantId, actorId, body } = input;
  let refundEntry: LedgerEntryDocument | null = null;
  let resultTenant: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const tenant = await lockTenant(workspace.id, tenantId, session);

    if (body.amount > tenant.balanceSummary.creditBalance) {
      throw new AppError(
        400,
        'INSUFFICIENT_CREDIT_BALANCE',
        `Nominal refund melebihi Credit Balance tersedia (${tenant.balanceSummary.creditBalance})`,
      );
    }

    const seq = tenant.nextSequenceNo;
    tenant.nextSequenceNo += 1;
    const runningAfter = applyEntryToSummary(
      tenant.balanceSummary,
      'REFUND',
      'DEBIT',
      body.amount,
      1,
    );

    const [created] = await LedgerEntry.create(
      [
        {
          workspaceId: workspace.id,
          propertyId,
          tenantId: tenant._id,
          sequenceNo: seq,
          entryDate: body.entryDate ? new Date(body.entryDate) : new Date(),
          entryType: 'REFUND',
          direction: 'DEBIT',
          category: 'REFUND',
          description: body.description ?? `Refund saldo (${body.method})`,
          amount: body.amount,
          runningBalanceAfter: runningAfter,
          rentalTransactionId: null,
          segmentId: null,
          paymentId: null,
          reversedEntryId: null,
          lineItems: [],
          notes: body.notes ?? '',
          createdBy: actorId,
        },
      ],
      { session },
    );

    await tenant.save({ session });
    refundEntry = created;
    resultTenant = tenant;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'ledger.refunded',
        entityType: 'ledger_entry',
        entityId: created._id,
        changes: {
          amount: { before: null, after: body.amount },
          method: { before: null, after: body.method },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          propertyId: propertyId.toString(),
        },
      },
      session,
    );
  });

  return {
    entry: toPublicLedgerEntry(refundEntry!),
    tenant: toPublicTenant(resultTenant!),
  };
}

// --- Read / Statement / Receipt Queries ---

export async function getTenantLedger(
  workspaceId: string,
  tenantId: string,
  options: { from?: Date; to?: Date; category?: LedgerCategory; limit?: number } = {},
) {
  if (!OBJECT_ID_RE.test(tenantId)) throw notFound();
  const tenant = await Tenant.findOne({ _id: tenantId, workspaceId }).lean();
  if (!tenant) throw notFound();

  const filter: Record<string, unknown> = { workspaceId, tenantId };
  if (options.category) filter.category = options.category;
  if (options.from || options.to) {
    const range: Record<string, Date> = {};
    if (options.from) range.$gte = options.from;
    if (options.to) range.$lte = options.to;
    filter.entryDate = mongoose.trusted(range);
  }

  const limit = Math.min(Math.max(options.limit ?? 200, 1), 500);
  const [entries, openCharges] = await Promise.all([
    LedgerEntry.find(filter).sort({ sequenceNo: 1 }).limit(limit).lean(),
    ChargeAllocationState.find({
      workspaceId,
      tenantId,
      status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
    })
      .sort({ chargeDate: 1, sequenceNo: 1 })
      .lean(),
  ]);

  return {
    tenant: toPublicTenant(tenant),
    entries: entries.map(toPublicLedgerEntry),
    openCharges: openCharges.map((c) => ({
      ledgerEntryId: c.ledgerEntryId.toString(),
      propertyId: c.propertyId.toString(),
      rentalTransactionId: c.rentalTransactionId
        ? c.rentalTransactionId.toString()
        : null,
      sequenceNo: c.sequenceNo,
      chargeDate: c.chargeDate,
      category: c.category,
      description: c.description,
      originalAmount: c.originalAmount,
      paidAmount: c.paidAmount,
      remainingAmount: c.remainingAmount,
      status: c.status,
    })),
  };
}

export async function getPaymentReceipt(workspaceId: string, paymentId: string) {
  if (!OBJECT_ID_RE.test(paymentId)) throw notFound();

  const payment = await Payment.findOne({ _id: paymentId, workspaceId }).lean();
  if (!payment) throw notFound();

  const [tenant, property, allocations] = await Promise.all([
    Tenant.findOne({ _id: payment.tenantId, workspaceId }).lean(),
    Property.findOne({ _id: payment.propertyId, workspaceId }).lean(),
    PaymentAllocation.find({ workspaceId, paymentId: payment._id })
      .sort({ createdAt: 1 })
      .populate<{ targetLedgerEntryId: LedgerEntryFields & { _id: Types.ObjectId } }>(
        'targetLedgerEntryId',
      )
      .lean(),
  ]);

  return {
    payment: toPublicPayment(payment),
    tenant: tenant ? toPublicTenant(tenant) : null,
    property: property
      ? { id: property._id.toString(), name: property.name, code: property.code, address: property.address, phone: property.phone }
      : null,
    allocations: allocations.map((a) => ({
      direction: a.direction,
      amount: a.amount,
      targetLedgerEntryId: a.targetLedgerEntryId?._id?.toString() ?? '',
      description: a.targetLedgerEntryId?.description ?? '',
      category: a.targetLedgerEntryId?.category ?? '',
      entryDate: a.targetLedgerEntryId?.entryDate ?? null,
    })),
  };
}

export async function listWorkspacePayments(
  workspace: WorkspaceContext,
  options: { propertyId?: string; tenantId?: string; limit?: number } = {},
) {
  const filter: Record<string, unknown> = { workspaceId: workspace.id };
  if (options.propertyId) {
    if (!OBJECT_ID_RE.test(options.propertyId)) throw notFound();
    assertPropertyAccess(workspace, options.propertyId);
    filter.propertyId = options.propertyId;
  } else if (workspace.assignedPropertyIds !== null) {
    filter.propertyId = mongoose.trusted({
      $in: workspace.assignedPropertyIds.map((id) => new mongoose.Types.ObjectId(id)),
    });
  }
  if (options.tenantId && OBJECT_ID_RE.test(options.tenantId)) {
    filter.tenantId = options.tenantId;
  }

  const limit = Math.min(Math.max(options.limit ?? 100, 1), 300);
  const docs = await Payment.find(filter).sort({ paidAt: -1 }).limit(limit).lean();
  return docs.map(toPublicPayment);
}

const fmtIdr = (v: number) =>
  `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(v)}`;

export async function getTenantStatement(
  workspaceId: string,
  tenantId: string,
  options: { from?: Date; to?: Date } = {},
) {
  const ledger = await getTenantLedger(workspaceId, tenantId, {
    from: options.from,
    to: options.to,
    limit: 500,
  });

  const s = ledger.tenant.balanceSummary;
  const whatsappSummary = [
    `*RINGKASAN TAGIHAN — ${ledger.tenant.displayName}*`,
    `Total Sewa Kamar: ${fmtIdr(s.totalRoomRental)}`,
    `Total Jajanan / Add-on: ${fmtIdr(s.totalAddons)}`,
    ...(s.totalFees > 0 ? [`Biaya Tambahan / Denda: ${fmtIdr(s.totalFees)}`] : []),
    ...(s.totalDiscounts > 0 ? [`Diskon: -${fmtIdr(s.totalDiscounts)}`] : []),
    `Total Pembayaran: ${fmtIdr(s.totalPayments)}`,
    ...(s.depositHeld > 0 ? [`Security Deposit Ditahan: ${fmtIdr(s.depositHeld)}`] : []),
    s.outstandingBalance > 0
      ? `*Sisa Tagihan (Outstanding): ${fmtIdr(s.outstandingBalance)}*`
      : s.creditBalance > 0
        ? `*Saldo Kredit (Deposit): ${fmtIdr(s.creditBalance)}*`
        : `*Status: LUNAS (SETTLED)*`,
  ].join('\n');

  return {
    ...ledger,
    generatedAt: new Date().toISOString(),
    whatsappSummary,
  };
}
