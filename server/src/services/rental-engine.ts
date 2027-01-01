import { randomUUID } from 'node:crypto';
import mongoose, { type ClientSession, type Types } from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import { ChargeAllocationState } from '../models/charge-allocation-state.js';
import { LedgerEntry } from '../models/ledger-entry.js';
import { PaymentAllocation } from '../models/payment-allocation.js';
import { Property } from '../models/property.js';
import { RatePlan } from '../models/rate-plan.js';
import {
  RentalTransaction,
  type BookingStatus,
  type RentalPaymentStatus,
  type RentalTransactionDocument,
  type RentalTransactionFields,
} from '../models/rental-transaction.js';
import { Room } from '../models/room.js';
import type {
  AddLateFeeBody,
  CancelRentalBody,
  CheckInRentalBody,
  CheckOutRentalBody,
  CreateRentalBody,
  ExtendRentalBody,
  QuoteRentalBody,
} from '../schemas/rental.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';
import { nextDocumentCode } from './counter.js';
import { assertWorkspaceFeature } from './plan-enforcement.js';
import {
  assertPropertyInWorkspace,
  lockTenant,
  postChargeInSession,
  recordPaymentInSession,
  registerRentalBillingSyncHook,
  toPublicLedgerEntry,
  toPublicPayment,
} from './ledger-engine.js';
import { computeRentalPricing } from './rental-pricing.js';
import { toPublicTenant } from './tenants.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

export function toPublicRental(
  doc:
    | (RentalTransactionFields & { _id: Types.ObjectId })
    | RentalTransactionDocument,
) {
  return {
    id: doc._id.toString(),
    workspaceId: doc.workspaceId.toString(),
    propertyId: doc.propertyId.toString(),
    roomId: doc.roomId.toString(),
    tenantId: doc.tenantId.toString(),
    transactionCode: doc.transactionCode,
    bookingDate: doc.bookingDate,
    checkInAt: doc.checkInAt,
    checkOutAt: doc.checkOutAt,
    actualCheckInAt: doc.actualCheckInAt ?? null,
    actualCheckOutAt: doc.actualCheckOutAt ?? null,
    bookingStatus: doc.bookingStatus,
    autoRenew: Boolean(doc.autoRenew),
    segments: (doc.segments ?? []).map((s) => ({
      segmentId: s.segmentId,
      segmentType: s.segmentType,
      startAt: s.startAt,
      endAt: s.endAt,
      ratePlanId: s.ratePlanId ? s.ratePlanId.toString() : null,
      ratePlanNameSnapshot: s.ratePlanNameSnapshot,
      billingUnitSnapshot: s.billingUnitSnapshot,
      durationValueSnapshot: s.durationValueSnapshot,
      unitCount: s.unitCount,
      unitPriceSnapshot: s.unitPriceSnapshot,
      subtotal: s.subtotal,
      discountAmount: s.discountAmount,
      netAmount: s.netAmount,
      manualOverrideReason: s.manualOverrideReason,
      ledgerEntryId: s.ledgerEntryId.toString(),
      createdBy: s.createdBy.toString(),
      createdAt: s.createdAt,
    })),
    billingSummary: {
      rentalSubtotal: doc.billingSummary?.rentalSubtotal ?? 0,
      additionalFeesTotal: doc.billingSummary?.additionalFeesTotal ?? 0,
      discountTotal: doc.billingSummary?.discountTotal ?? 0,
      totalBilled: doc.billingSummary?.totalBilled ?? 0,
      totalPaid: doc.billingSummary?.totalPaid ?? 0,
      paymentStatus: doc.billingSummary?.paymentStatus ?? 'UNPAID',
    },
    notes: doc.notes,
    cancelReason: doc.cancelReason,
    version: doc.version,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

/**
 * Sinkronisasi atomik billingSummary RentalTransaction berdasarkan ChargeAllocationState.
 * Didaftarkan ke LedgerEngine agar setiap pembayaran/FIFO/diskon/reversal langsung meng-update status sewa.
 */
export async function syncRentalBillingInSession(
  workspaceId: string,
  rentalIds: Types.ObjectId[],
  session: ClientSession,
): Promise<void> {
  for (const rentalId of rentalIds) {
    const rental = await RentalTransaction.findOne({
      _id: rentalId,
      workspaceId,
    }).session(session);
    if (!rental) continue;

    const states = await ChargeAllocationState.find({
      workspaceId,
      rentalTransactionId: rental._id,
      status: mongoose.trusted({ $ne: 'VOIDED' }),
    })
      .session(session)
      .lean();

    const rentalSubtotal = rental.segments.reduce((s, seg) => s + seg.subtotal, 0);
    const discountTotal = rental.segments.reduce(
      (s, seg) => s + seg.discountAmount,
      0,
    );

    const additionalFeesTotal = states
      .filter((st) => st.category !== 'ROOM_RENTAL')
      .reduce((s, st) => s + st.originalAmount, 0);

    const grossCharges = states.reduce((s, st) => s + st.originalAmount, 0);
    const grossPaidWithDiscounts = states.reduce((s, st) => s + st.paidAmount, 0);
    const remainingTotal = states.reduce((s, st) => s + st.remainingAmount, 0);

    const totalBilled = Math.max(0, grossCharges - discountTotal);
    const totalPaid = Math.max(0, grossPaidWithDiscounts - discountTotal);

    let paymentStatus: RentalPaymentStatus = 'UNPAID';
    if (totalBilled === 0 || remainingTotal === 0) {
      paymentStatus = 'PAID';
    } else if (totalPaid > 0) {
      paymentStatus = 'PARTIAL';
    }

    rental.billingSummary = {
      rentalSubtotal,
      additionalFeesTotal,
      discountTotal,
      totalBilled,
      totalPaid,
      paymentStatus,
    };
    await rental.save({ session });
  }
}

// Daftarkan hook sinkronisasi otomatis ke LedgerEngine
registerRentalBillingSyncHook(syncRentalBillingInSession);

async function resolveRatePlanForRoom(input: {
  workspaceId: string;
  propertyId: Types.ObjectId;
  roomId: Types.ObjectId;
  roomTypeId: Types.ObjectId | null;
  ratePlanId?: string | null;
  session?: ClientSession;
}) {
  const { workspaceId, propertyId, roomId, roomTypeId, ratePlanId, session } =
    input;
  if (!ratePlanId) return null;

  const q = RatePlan.findOne({
    _id: ratePlanId,
    workspaceId,
    propertyId,
    isActive: true,
  });
  if (session) q.session(session);
  const plan = await q.lean();

  if (!plan) {
    throw new AppError(
      404,
      'RATE_PLAN_NOT_FOUND',
      'Paket tarif tidak ditemukan atau nonaktif di properti ini',
    );
  }

  // Pastikan rate plan berlaku untuk kamar ini
  if (plan.scope === 'ROOM' && plan.targetId?.toString() !== roomId.toString()) {
    throw new AppError(
      400,
      'RATE_PLAN_SCOPE_MISMATCH',
      'Paket tarif ini tidak berlaku untuk kamar yang dipilih',
    );
  }
  if (
    plan.scope === 'ROOM_TYPE' &&
    (!roomTypeId || plan.targetId?.toString() !== roomTypeId.toString())
  ) {
    throw new AppError(
      400,
      'RATE_PLAN_SCOPE_MISMATCH',
      'Paket tarif ini tidak berlaku untuk tipe kamar yang dipilih',
    );
  }

  return plan;
}

async function findOverlappingRentals(input: {
  workspaceId: string;
  roomId: Types.ObjectId;
  startAt: Date;
  endAt: Date;
  bufferMinutes: number;
  excludeRentalId?: Types.ObjectId;
  session?: ClientSession;
}) {
  const {
    workspaceId,
    roomId,
    startAt,
    endAt,
    bufferMinutes,
    excludeRentalId,
    session,
  } = input;

  const bufferMs = Math.max(0, bufferMinutes) * 60_000;
  const windowEnd = new Date(endAt.getTime() + bufferMs);
  const windowStart = new Date(startAt.getTime() - bufferMs);

  const filter: Record<string, unknown> = {
    workspaceId,
    roomId,
    bookingStatus: mongoose.trusted({ $in: ['RESERVED', 'CHECKED_IN'] }),
    checkInAt: mongoose.trusted({ $lt: windowEnd }),
    checkOutAt: mongoose.trusted({ $gt: windowStart }),
  };
  if (excludeRentalId) {
    filter._id = mongoose.trusted({ $ne: excludeRentalId });
  }

  const q = RentalTransaction.find(filter)
    .select('_id transactionCode checkInAt checkOutAt bookingStatus tenantId')
    .sort({ checkInAt: 1 });
  if (session) q.session(session);
  return q.lean();
}

function assertOverridePermission(
  workspace: WorkspaceContext,
  manualUnitPrice: number | undefined,
  discountAmount: number | undefined,
): void {
  const hasOverride =
    manualUnitPrice !== undefined ||
    (discountAmount !== undefined && discountAmount > 0);
  if (hasOverride && workspace.role !== 'owner' && workspace.role !== 'admin') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Manual price override atau diskon hanya boleh dilakukan oleh Owner atau Admin',
    );
  }
}

async function postDiscountForChargeInSession(input: {
  workspaceId: string;
  propertyId: Types.ObjectId;
  tenant: Awaited<ReturnType<typeof lockTenant>>;
  actorId: string;
  rentalTransactionId: Types.ObjectId;
  targetChargeState: Awaited<ReturnType<typeof postChargeInSession>>['chargeState'];
  discountAmount: number;
  entryDate: Date;
  description: string;
  session: ClientSession;
}) {
  const {
    workspaceId,
    propertyId,
    tenant,
    actorId,
    rentalTransactionId,
    targetChargeState,
    discountAmount,
    entryDate,
    description,
    session,
  } = input;

  if (discountAmount <= 0) return;

  const seq = tenant.nextSequenceNo;
  tenant.nextSequenceNo += 1;

  tenant.balanceSummary.totalDiscounts += discountAmount;
  const netBefore =
    tenant.balanceSummary.outstandingBalance -
    tenant.balanceSummary.creditBalance;
  const netAfter = netBefore - discountAmount;
  tenant.balanceSummary.outstandingBalance = Math.max(0, netAfter);
  tenant.balanceSummary.creditBalance = Math.max(0, -netAfter);
  tenant.balanceSummary.accountStatus =
    netAfter > 0
      ? 'OUTSTANDING'
      : netAfter < 0
        ? 'CREDIT_BALANCE'
        : 'SETTLED';

  const [discountEntry] = await LedgerEntry.create(
    [
      {
        workspaceId,
        propertyId,
        tenantId: tenant._id,
        sequenceNo: seq,
        entryDate,
        entryType: 'DISCOUNT',
        direction: 'CREDIT',
        category: 'DISCOUNT',
        description,
        amount: discountAmount,
        runningBalanceAfter: netAfter,
        rentalTransactionId,
        segmentId: null,
        paymentId: null,
        reversedEntryId: null,
        lineItems: [],
        notes: '',
        createdBy: actorId,
      },
    ],
    { session },
  );

  const alloc = Math.min(discountAmount, targetChargeState.remainingAmount);
  if (alloc > 0) {
    targetChargeState.paidAmount += alloc;
    targetChargeState.remainingAmount = Math.max(
      0,
      targetChargeState.originalAmount - targetChargeState.paidAmount,
    );
    targetChargeState.status =
      targetChargeState.remainingAmount === 0 ? 'PAID' : 'PARTIAL';
    await targetChargeState.save({ session });

    await PaymentAllocation.create(
      [
        {
          workspaceId,
          tenantId: tenant._id,
          direction: 'APPLY',
          paymentId: null,
          sourceLedgerEntryId: discountEntry._id,
          targetLedgerEntryId: targetChargeState.ledgerEntryId,
          rentalTransactionId,
          amount: alloc,
        },
      ],
      { session },
    );
  }

  await tenant.save({ session });
}

// --- Public Service Operations ---

export async function quoteRental(input: {
  workspace: WorkspaceContext;
  body: QuoteRentalBody;
}) {
  const { workspace, body } = input;
  if (!OBJECT_ID_RE.test(body.propertyId) || !OBJECT_ID_RE.test(body.roomId)) {
    throw notFound();
  }

  const property = await Property.findOne({
    _id: body.propertyId,
    workspaceId: workspace.id,
  }).lean();
  if (!property) throw notFound();
  assertPropertyAccess(workspace, body.propertyId);

  const room = await Room.findOne({
    _id: body.roomId,
    workspaceId: workspace.id,
    propertyId: property._id,
  }).lean();
  if (!room) throw notFound();

  const checkInAt = new Date(body.checkInAt);
  const checkOutAt = new Date(body.checkOutAt);

  const ratePlan = await resolveRatePlanForRoom({
    workspaceId: workspace.id,
    propertyId: property._id,
    roomId: room._id,
    roomTypeId: room.roomTypeId,
    ratePlanId: body.ratePlanId,
  });

  const pricing = computeRentalPricing({
    startAt: checkInAt,
    endAt: checkOutAt,
    ratePlan,
    customRateName: body.customRateName,
    customBillingUnit: body.customBillingUnit,
    manualUnitPrice: body.manualUnitPrice,
    discountAmount: body.discountAmount,
  });

  const conflicts = await findOverlappingRentals({
    workspaceId: workspace.id,
    roomId: room._id,
    startAt: checkInAt,
    endAt: checkOutAt,
    bufferMinutes: property.settings?.defaultTurnoverBufferMinutes ?? 0,
    excludeRentalId: body.excludeRentalId
      ? new mongoose.Types.ObjectId(body.excludeRentalId)
      : undefined,
  });

  const roomBlocked =
    room.operationalStatus === 'MAINTENANCE' ||
    room.operationalStatus === 'INACTIVE';

  return {
    available: !roomBlocked && conflicts.length === 0,
    roomOperationalStatus: room.operationalStatus,
    conflicts: conflicts.map((c) => ({
      id: c._id.toString(),
      transactionCode: c.transactionCode,
      checkInAt: c.checkInAt,
      checkOutAt: c.checkOutAt,
      bookingStatus: c.bookingStatus,
    })),
    pricing,
  };
}

export async function createRental(input: {
  workspace: WorkspaceContext;
  actorId: string;
  body: CreateRentalBody;
}) {
  const { workspace, actorId, body } = input;
  assertOverridePermission(workspace, body.manualUnitPrice, body.discountAmount);

  let createdRental: RentalTransactionDocument | null = null;
  let updatedTenant: ReturnType<typeof toPublicTenant> | null = null;
  let initialPaymentPublic: ReturnType<typeof toPublicPayment> | null = null;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const property = await Property.findById(propertyId).session(session).lean();
    if (!property) throw notFound();

    if (body.autoRenew) {
      await assertWorkspaceFeature(workspace.id, 'recurring_billing', session);
    }

    // 1. Room Lock (anti double-booking race condition!)
    const room = await Room.findOneAndUpdate(
      { _id: body.roomId, workspaceId: workspace.id, propertyId },
      { $inc: { bookingRevision: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!room) throw notFound();

    if (
      room.operationalStatus === 'MAINTENANCE' ||
      room.operationalStatus === 'INACTIVE'
    ) {
      throw new AppError(
        409,
        'ROOM_UNAVAILABLE',
        `Kamar ${room.roomCode} sedang berstatus ${room.operationalStatus}`,
      );
    }

    const checkInAt = new Date(body.checkInAt);
    const checkOutAt = new Date(body.checkOutAt);
    const bookingDate = body.bookingDate ? new Date(body.bookingDate) : new Date();

    const ratePlan = await resolveRatePlanForRoom({
      workspaceId: workspace.id,
      propertyId,
      roomId: room._id,
      roomTypeId: room.roomTypeId,
      ratePlanId: body.ratePlanId,
      session,
    });

    const pricing = computeRentalPricing({
      startAt: checkInAt,
      endAt: checkOutAt,
      ratePlan,
      customRateName: body.customRateName,
      customBillingUnit: body.customBillingUnit,
      manualUnitPrice: body.manualUnitPrice,
      discountAmount: body.discountAmount,
    });

    const conflicts = await findOverlappingRentals({
      workspaceId: workspace.id,
      roomId: room._id,
      startAt: checkInAt,
      endAt: checkOutAt,
      bufferMinutes: property.settings?.defaultTurnoverBufferMinutes ?? 0,
      session,
    });

    if (conflicts.length > 0) {
      throw new AppError(
        409,
        'ROOM_CONFLICT',
        `Jadwal kamar ${room.roomCode} bentrok dengan transaksi ${conflicts[0].transactionCode}`,
        {
          conflicts: conflicts.map((c) => ({
            id: c._id.toString(),
            transactionCode: c.transactionCode,
            checkInAt: c.checkInAt,
            checkOutAt: c.checkOutAt,
          })),
        },
      );
    }

    // 2. Tenant Ledger Lock
    const tenant = await lockTenant(workspace.id, body.tenantId, session);
    const rentalId = new mongoose.Types.ObjectId();
    const transactionCode = await nextDocumentCode(
      workspace.id,
      'TRX',
      bookingDate,
      session,
    );
    const segmentId = randomUUID();

    // 3. Post RENTAL_CHARGE ke Immutable Ledger (gross subtotal) + DISCOUNT (jika ada)
    const chargeResult = await postChargeInSession({
      workspaceId: workspace.id,
      propertyId,
      tenant,
      actorId,
      entryType: 'RENTAL_CHARGE',
      category: 'ROOM_RENTAL',
      description: `Sewa ${room.roomCode} (${pricing.ratePlanNameSnapshot}) ${transactionCode}`,
      amount: pricing.subtotal,
      entryDate: checkInAt,
      rentalTransactionId: rentalId,
      segmentId,
      notes: body.notes ?? '',
      session,
    });

    if (pricing.discountAmount > 0) {
      await postDiscountForChargeInSession({
        workspaceId: workspace.id,
        propertyId,
        tenant,
        actorId,
        rentalTransactionId: rentalId,
        targetChargeState: chargeResult.chargeState,
        discountAmount: pricing.discountAmount,
        entryDate: checkInAt,
        description: `Diskon Sewa ${transactionCode}`,
        session,
      });
    }

    const bookingStatus: BookingStatus = body.checkInImmediately
      ? 'CHECKED_IN'
      : 'RESERVED';

    const [rental] = await RentalTransaction.create(
      [
        {
          _id: rentalId,
          workspaceId: workspace.id,
          propertyId,
          roomId: room._id,
          tenantId: tenant._id,
          transactionCode,
          bookingDate,
          checkInAt,
          checkOutAt,
          actualCheckInAt: body.checkInImmediately ? new Date() : null,
          actualCheckOutAt: null,
          bookingStatus,
          autoRenew: Boolean(body.autoRenew),
          segments: [
            {
              segmentId,
              segmentType: 'INITIAL',
              startAt: checkInAt,
              endAt: checkOutAt,
              ratePlanId: ratePlan ? ratePlan._id : null,
              ratePlanNameSnapshot: pricing.ratePlanNameSnapshot,
              billingUnitSnapshot: pricing.billingUnitSnapshot,
              durationValueSnapshot: pricing.durationValueSnapshot,
              unitCount: pricing.unitCount,
              unitPriceSnapshot: pricing.unitPriceSnapshot,
              subtotal: pricing.subtotal,
              discountAmount: pricing.discountAmount,
              netAmount: pricing.netAmount,
              manualOverrideReason: body.manualOverrideReason ?? '',
              ledgerEntryId: chargeResult.entry._id,
              createdBy: new mongoose.Types.ObjectId(actorId),
              createdAt: new Date(),
            },
          ],
          notes: body.notes ?? '',
          cancelReason: '',
          version: 1,
          createdBy: new mongoose.Types.ObjectId(actorId),
        },
      ],
      { session },
    );

    // Update status operasional kamar
    if (body.checkInImmediately) {
      room.operationalStatus = 'OCCUPIED';
      await room.save({ session });
    } else if (room.operationalStatus === 'AVAILABLE') {
      room.operationalStatus = 'RESERVED';
      await room.save({ session });
    }

    // 4. Opsional pembayaran awal di saat booking/check-in
    if (body.initialPayment) {
      const pay = await recordPaymentInSession({
        workspaceId: workspace.id,
        propertyId,
        tenant,
        actorId,
        amount: body.initialPayment.amount,
        method: body.initialPayment.method,
        externalRef: body.initialPayment.externalRef ?? '',
        paidAt: bookingDate,
        allocationMode: 'AUTO_FIFO',
        overpaymentHandling: body.initialPayment.overpaymentHandling,
        notes: body.initialPayment.notes ?? `Pembayaran awal ${transactionCode}`,
        session,
      });
      initialPaymentPublic = toPublicPayment(pay.payment);
    }

    // 5. Sinkronkan billingSummary rental
    await syncRentalBillingInSession(workspace.id, [rental._id], session);
    const refreshedRental = await RentalTransaction.findById(rental._id).session(
      session,
    );
    createdRental = refreshedRental!;
    updatedTenant = toPublicTenant(tenant);

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'rental.created',
        entityType: 'rental_transaction',
        entityId: rental._id,
        changes: {
          bookingStatus: { before: null, after: bookingStatus },
          subtotal: { before: null, after: pricing.subtotal },
          discountAmount: { before: null, after: pricing.discountAmount },
        },
        metadata: {
          transactionCode,
          propertyId: propertyId.toString(),
          roomCode: room.roomCode,
          tenantId: tenant._id.toString(),
          ratePlan: pricing.ratePlanNameSnapshot,
        },
      },
      session,
    );
  });

  return {
    rental: toPublicRental(createdRental!),
    tenant: updatedTenant!,
    initialPayment: initialPaymentPublic,
  };
}

export async function checkInRental(input: {
  workspace: WorkspaceContext;
  rentalId: string;
  actorId: string;
  body: CheckInRentalBody;
}) {
  const { workspace, rentalId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(rentalId)) throw notFound();

  let updated: RentalTransactionDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const rental = await RentalTransaction.findOne({
      _id: rentalId,
      workspaceId: workspace.id,
    }).session(session);
    if (!rental) throw notFound();
    assertPropertyAccess(workspace, rental.propertyId.toString());

    if (rental.bookingStatus !== 'RESERVED') {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Tidak dapat check-in dari status ${rental.bookingStatus}`,
      );
    }

    rental.bookingStatus = 'CHECKED_IN';
    rental.actualCheckInAt = body.actualCheckInAt
      ? new Date(body.actualCheckInAt)
      : new Date();
    if (body.notes) rental.notes = body.notes;
    rental.version += 1;
    await rental.save({ session });

    await Room.updateOne(
      { _id: rental.roomId, workspaceId: workspace.id },
      { $set: { operationalStatus: 'OCCUPIED' } },
      { session },
    );

    updated = rental;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'rental.checked_in',
        entityType: 'rental_transaction',
        entityId: rental._id,
        changes: {
          bookingStatus: { before: 'RESERVED', after: 'CHECKED_IN' },
        },
        metadata: { transactionCode: rental.transactionCode },
      },
      session,
    );
  });

  return { rental: toPublicRental(updated!) };
}

/**
 * Opsi A — Extend In-Place: Menambah Rate Segment baru di transaksi sewa yang sama
 * (mendukung pergantian paket tarif tengah jalan, mis. Solo <-> Sleepover) + auto-post Ledger.
 */
export async function extendRental(input: {
  workspace: WorkspaceContext;
  rentalId: string;
  actorId: string;
  body: ExtendRentalBody;
}) {
  const { workspace, rentalId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(rentalId)) throw notFound();
  assertOverridePermission(workspace, body.manualUnitPrice, body.discountAmount);

  let updatedRental: RentalTransactionDocument | null = null;
  let updatedTenant: ReturnType<typeof toPublicTenant> | null = null;

  await mongoose.connection.transaction(async (session) => {
    const rental = await RentalTransaction.findOne({
      _id: rentalId,
      workspaceId: workspace.id,
    }).session(session);
    if (!rental) throw notFound();
    assertPropertyAccess(workspace, rental.propertyId.toString());

    if (
      rental.bookingStatus !== 'RESERVED' &&
      rental.bookingStatus !== 'CHECKED_IN'
    ) {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Tidak dapat memperpanjang sewa dengan status ${rental.bookingStatus}`,
      );
    }

    const newCheckOutAt = new Date(body.newCheckOutAt);
    if (newCheckOutAt.getTime() <= rental.checkOutAt.getTime()) {
      throw new AppError(
        400,
        'INVALID_EXTENSION_DATE',
        'Waktu check-out baru harus setelah waktu check-out saat ini',
      );
    }

    const property = await Property.findById(rental.propertyId)
      .session(session)
      .lean();
    if (!property) throw notFound();

    // Room Lock + cek overlap pada rentang perpanjangan [oldCheckOut, newCheckOut]
    const room = await Room.findOneAndUpdate(
      { _id: rental.roomId, workspaceId: workspace.id },
      { $inc: { bookingRevision: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!room) throw notFound();

    const conflicts = await findOverlappingRentals({
      workspaceId: workspace.id,
      roomId: room._id,
      startAt: rental.checkOutAt,
      endAt: newCheckOutAt,
      bufferMinutes: property.settings?.defaultTurnoverBufferMinutes ?? 0,
      excludeRentalId: rental._id,
      session,
    });

    if (conflicts.length > 0) {
      throw new AppError(
        409,
        'ROOM_CONFLICT',
        `Perpanjangan bentrok dengan reservasi ${conflicts[0].transactionCode}`,
      );
    }

    const ratePlan = await resolveRatePlanForRoom({
      workspaceId: workspace.id,
      propertyId: rental.propertyId,
      roomId: room._id,
      roomTypeId: room.roomTypeId,
      ratePlanId: body.ratePlanId,
      session,
    });

    const segStart = rental.checkOutAt;
    const pricing = computeRentalPricing({
      startAt: segStart,
      endAt: newCheckOutAt,
      ratePlan,
      customRateName: body.customRateName,
      customBillingUnit: body.customBillingUnit,
      manualUnitPrice: body.manualUnitPrice,
      discountAmount: body.discountAmount,
    });

    const tenant = await lockTenant(
      workspace.id,
      rental.tenantId.toString(),
      session,
    );
    const segmentId = randomUUID();

    const chargeResult = await postChargeInSession({
      workspaceId: workspace.id,
      propertyId: rental.propertyId,
      tenant,
      actorId,
      entryType: 'RENTAL_CHARGE',
      category: 'ROOM_RENTAL',
      description: `Perpanjangan ${room.roomCode} (${pricing.ratePlanNameSnapshot}) ${rental.transactionCode}`,
      amount: pricing.subtotal,
      entryDate: segStart,
      rentalTransactionId: rental._id,
      segmentId,
      notes: body.notes ?? '',
      session,
    });

    if (pricing.discountAmount > 0) {
      await postDiscountForChargeInSession({
        workspaceId: workspace.id,
        propertyId: rental.propertyId,
        tenant,
        actorId,
        rentalTransactionId: rental._id,
        targetChargeState: chargeResult.chargeState,
        discountAmount: pricing.discountAmount,
        entryDate: segStart,
        description: `Diskon Perpanjangan ${rental.transactionCode}`,
        session,
      });
    }

    const prevCheckOut = rental.checkOutAt;
    rental.checkOutAt = newCheckOutAt;
    rental.segments.push({
      segmentId,
      segmentType: 'EXTENSION',
      startAt: segStart,
      endAt: newCheckOutAt,
      ratePlanId: ratePlan ? ratePlan._id : null,
      ratePlanNameSnapshot: pricing.ratePlanNameSnapshot,
      billingUnitSnapshot: pricing.billingUnitSnapshot,
      durationValueSnapshot: pricing.durationValueSnapshot,
      unitCount: pricing.unitCount,
      unitPriceSnapshot: pricing.unitPriceSnapshot,
      subtotal: pricing.subtotal,
      discountAmount: pricing.discountAmount,
      netAmount: pricing.netAmount,
      manualOverrideReason: body.manualOverrideReason ?? '',
      ledgerEntryId: chargeResult.entry._id,
      createdBy: new mongoose.Types.ObjectId(actorId),
      createdAt: new Date(),
    });
    rental.version += 1;
    await rental.save({ session });

    await syncRentalBillingInSession(workspace.id, [rental._id], session);
    const refreshed = await RentalTransaction.findById(rental._id).session(
      session,
    );
    updatedRental = refreshed!;
    updatedTenant = toPublicTenant(tenant);

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'rental.extended',
        entityType: 'rental_transaction',
        entityId: rental._id,
        changes: {
          checkOutAt: {
            before: prevCheckOut.toISOString(),
            after: newCheckOutAt.toISOString(),
          },
          segmentSubtotal: { before: null, after: pricing.subtotal },
        },
        metadata: {
          transactionCode: rental.transactionCode,
          ratePlan: pricing.ratePlanNameSnapshot,
          segmentId,
        },
      },
      session,
    );
  });

  return {
    rental: toPublicRental(updatedRental!),
    tenant: updatedTenant!,
  };
}

export async function addLateFee(input: {
  workspace: WorkspaceContext;
  rentalId: string;
  actorId: string;
  body: AddLateFeeBody;
}) {
  const { workspace, rentalId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(rentalId)) throw notFound();

  let feeEntry: ReturnType<typeof toPublicLedgerEntry> | null = null;
  let updatedRental: RentalTransactionDocument | null = null;
  let updatedTenant: ReturnType<typeof toPublicTenant> | null = null;

  await mongoose.connection.transaction(async (session) => {
    const rental = await RentalTransaction.findOne({
      _id: rentalId,
      workspaceId: workspace.id,
    }).session(session);
    if (!rental) throw notFound();
    assertPropertyAccess(workspace, rental.propertyId.toString());

    const tenant = await lockTenant(
      workspace.id,
      rental.tenantId.toString(),
      session,
    );

    const posted = await postChargeInSession({
      workspaceId: workspace.id,
      propertyId: rental.propertyId,
      tenant,
      actorId,
      entryType: 'FEE_CHARGE',
      category: 'LATE_FEE',
      description:
        body.description ?? `Denda Late Check-Out (${rental.transactionCode})`,
      amount: body.amount,
      entryDate: body.entryDate ? new Date(body.entryDate) : new Date(),
      rentalTransactionId: rental._id,
      notes: body.notes ?? '',
      session,
    });

    await syncRentalBillingInSession(workspace.id, [rental._id], session);
    const refreshed = await RentalTransaction.findById(rental._id).session(
      session,
    );
    feeEntry = toPublicLedgerEntry(posted.entry);
    updatedRental = refreshed!;
    updatedTenant = toPublicTenant(tenant);

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'rental.late_fee_added',
        entityType: 'rental_transaction',
        entityId: rental._id,
        changes: { lateFee: { before: null, after: body.amount } },
        metadata: { transactionCode: rental.transactionCode },
      },
      session,
    );
  });

  return {
    entry: feeEntry!,
    rental: toPublicRental(updatedRental!),
    tenant: updatedTenant!,
  };
}

export async function checkOutRental(input: {
  workspace: WorkspaceContext;
  rentalId: string;
  actorId: string;
  body: CheckOutRentalBody;
}) {
  const { workspace, rentalId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(rentalId)) throw notFound();

  let updatedRental: RentalTransactionDocument | null = null;
  let outstandingWarning = false;

  await mongoose.connection.transaction(async (session) => {
    const rental = await RentalTransaction.findOne({
      _id: rentalId,
      workspaceId: workspace.id,
    }).session(session);
    if (!rental) throw notFound();
    assertPropertyAccess(workspace, rental.propertyId.toString());

    if (rental.bookingStatus !== 'CHECKED_IN') {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Tidak dapat check-out dari status ${rental.bookingStatus}`,
      );
    }

    const property = await Property.findById(rental.propertyId)
      .session(session)
      .lean();
    const tenant = await lockTenant(
      workspace.id,
      rental.tenantId.toString(),
      session,
    );

    const hasDebt =
      tenant.balanceSummary.outstandingBalance > 0 ||
      rental.billingSummary.paymentStatus !== 'PAID';

    if (
      hasDebt &&
      workspace.role === 'staff' &&
      property?.settings?.allowStaffCheckOutWithDebt === false
    ) {
      throw new AppError(
        403,
        'DEBT_CHECKOUT_NOT_ALLOWED',
        'Kebijakan properti melarang Staff melakukan check-out saat masih ada tunggakan. Hubungi Owner/Admin.',
        { outstandingBalance: tenant.balanceSummary.outstandingBalance },
      );
    }

    outstandingWarning = hasDebt;
    rental.bookingStatus = 'CHECKED_OUT';
    rental.actualCheckOutAt = body.actualCheckOutAt
      ? new Date(body.actualCheckOutAt)
      : new Date();
    if (body.notes) rental.notes = body.notes;
    rental.version += 1;
    await rental.save({ session });

    // Ubah status kamar ke CLEANING atau AVAILABLE (kecuali ada booking aktif lain)
    await Room.updateOne(
      { _id: rental.roomId, workspaceId: workspace.id },
      { $set: { operationalStatus: body.nextRoomStatus } },
      { session },
    );

    updatedRental = rental;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'rental.checked_out',
        entityType: 'rental_transaction',
        entityId: rental._id,
        changes: {
          bookingStatus: { before: 'CHECKED_IN', after: 'CHECKED_OUT' },
          roomStatus: { before: 'OCCUPIED', after: body.nextRoomStatus },
        },
        metadata: {
          transactionCode: rental.transactionCode,
          checkedOutWithDebt: hasDebt,
          outstandingBalance: tenant.balanceSummary.outstandingBalance,
        },
      },
      session,
    );
  });

  return {
    rental: toPublicRental(updatedRental!),
    checkedOutWithDebt: outstandingWarning,
  };
}

export async function cancelRental(input: {
  workspace: WorkspaceContext;
  rentalId: string;
  actorId: string;
  body: CancelRentalBody;
}) {
  const { workspace, rentalId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(rentalId)) throw notFound();

  if (
    body.cancellationFee &&
    body.cancellationFee > 0 &&
    workspace.role !== 'owner' &&
    workspace.role !== 'admin'
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Pengenaan biaya pembatalan hanya boleh oleh Owner atau Admin',
    );
  }

  let updatedRental: RentalTransactionDocument | null = null;
  let updatedTenant: ReturnType<typeof toPublicTenant> | null = null;

  await mongoose.connection.transaction(async (session) => {
    const rental = await RentalTransaction.findOne({
      _id: rentalId,
      workspaceId: workspace.id,
    }).session(session);
    if (!rental) throw notFound();
    assertPropertyAccess(workspace, rental.propertyId.toString());

    if (rental.bookingStatus !== 'RESERVED') {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Hanya reservasi berstatus RESERVED yang dapat dibatalkan (status saat ini: ${rental.bookingStatus})`,
      );
    }

    const tenant = await lockTenant(
      workspace.id,
      rental.tenantId.toString(),
      session,
    );
    const now = new Date();

    // Reverse seluruh charge sewa milik rental ini di Ledger
    const rentalStates = await ChargeAllocationState.find({
      workspaceId: workspace.id,
      rentalTransactionId: rental._id,
      status: mongoose.trusted({ $ne: 'VOIDED' }),
    }).session(session);

    for (const st of rentalStates) {
      const seq = tenant.nextSequenceNo;
      tenant.nextSequenceNo += 1;

      tenant.balanceSummary.totalRoomRental = Math.max(
        0,
        tenant.balanceSummary.totalRoomRental - st.originalAmount,
      );
      tenant.balanceSummary.totalCharges = Math.max(
        0,
        tenant.balanceSummary.totalCharges - st.originalAmount,
      );
      const netBefore =
        tenant.balanceSummary.outstandingBalance -
        tenant.balanceSummary.creditBalance;
      const netAfter = netBefore - st.originalAmount;
      tenant.balanceSummary.outstandingBalance = Math.max(0, netAfter);
      tenant.balanceSummary.creditBalance = Math.max(0, -netAfter);
      tenant.balanceSummary.accountStatus =
        netAfter > 0
          ? 'OUTSTANDING'
          : netAfter < 0
            ? 'CREDIT_BALANCE'
            : 'SETTLED';

      const [revEntry] = await LedgerEntry.create(
        [
          {
            workspaceId: workspace.id,
            propertyId: rental.propertyId,
            tenantId: tenant._id,
            sequenceNo: seq,
            entryDate: now,
            entryType: 'REVERSAL',
            direction: 'CREDIT',
            category: 'REVERSAL',
            description: `Pembatalan Sewa ${rental.transactionCode}`,
            amount: st.originalAmount,
            runningBalanceAfter: netAfter,
            rentalTransactionId: rental._id,
            segmentId: null,
            paymentId: null,
            reversedEntryId: st.ledgerEntryId,
            lineItems: [],
            notes: body.reason,
            createdBy: actorId,
          },
        ],
        { session },
      );

      if (st.paidAmount > 0) {
        await PaymentAllocation.create(
          [
            {
              workspaceId: workspace.id,
              tenantId: tenant._id,
              direction: 'RELEASE',
              paymentId: null,
              sourceLedgerEntryId: revEntry._id,
              targetLedgerEntryId: st.ledgerEntryId,
              rentalTransactionId: rental._id,
              amount: st.paidAmount,
            },
          ],
          { session },
        );
      }

      st.status = 'VOIDED';
      st.paidAmount = 0;
      st.remainingAmount = 0;
      await st.save({ session });
    }

    await tenant.save({ session });

    // Opsional biaya pembatalan (cancellation fee)
    if (body.cancellationFee && body.cancellationFee > 0) {
      await postChargeInSession({
        workspaceId: workspace.id,
        propertyId: rental.propertyId,
        tenant,
        actorId,
        entryType: 'FEE_CHARGE',
        category: 'ADDITIONAL_CHARGE',
        description: `Biaya Pembatalan (${rental.transactionCode})`,
        amount: body.cancellationFee,
        entryDate: now,
        rentalTransactionId: rental._id,
        notes: body.reason,
        session,
      });
    }

    rental.bookingStatus = 'CANCELLED';
    rental.cancelReason = body.reason;
    rental.version += 1;
    await rental.save({ session });

    // Kembalikan status kamar ke AVAILABLE jika tidak ada booking aktif lainnya
    const otherActive = await RentalTransaction.exists({
      workspaceId: workspace.id,
      roomId: rental.roomId,
      _id: mongoose.trusted({ $ne: rental._id }),
      bookingStatus: mongoose.trusted({ $in: ['RESERVED', 'CHECKED_IN'] }),
    }).session(session);

    if (!otherActive) {
      await Room.updateOne(
        {
          _id: rental.roomId,
          workspaceId: workspace.id,
          operationalStatus: 'RESERVED',
        },
        { $set: { operationalStatus: 'AVAILABLE' } },
        { session },
      );
    }

    await syncRentalBillingInSession(workspace.id, [rental._id], session);
    const refreshed = await RentalTransaction.findById(rental._id).session(
      session,
    );
    updatedRental = refreshed!;
    updatedTenant = toPublicTenant(tenant);

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'rental.cancelled',
        entityType: 'rental_transaction',
        entityId: rental._id,
        changes: {
          bookingStatus: { before: 'RESERVED', after: 'CANCELLED' },
        },
        metadata: {
          transactionCode: rental.transactionCode,
          reason: body.reason,
          cancellationFee: body.cancellationFee ?? 0,
        },
      },
      session,
    );
  });

  return {
    rental: toPublicRental(updatedRental!),
    tenant: updatedTenant!,
  };
}

// --- Read / Calendar Timeline Queries ---

export async function listRentals(
  workspace: WorkspaceContext,
  filters: {
    propertyId?: string;
    roomId?: string;
    tenantId?: string;
    bookingStatus?: BookingStatus;
    from?: Date;
    to?: Date;
    limit?: number;
  } = {},
) {
  const query: Record<string, unknown> = { workspaceId: workspace.id };

  if (filters.propertyId) {
    if (!OBJECT_ID_RE.test(filters.propertyId)) throw notFound();
    assertPropertyAccess(workspace, filters.propertyId);
    query.propertyId = filters.propertyId;
  } else if (workspace.assignedPropertyIds !== null) {
    query.propertyId = mongoose.trusted({
      $in: workspace.assignedPropertyIds.map((id) => new mongoose.Types.ObjectId(id)),
    });
  }

  if (filters.roomId && OBJECT_ID_RE.test(filters.roomId)) {
    query.roomId = filters.roomId;
  }
  if (filters.tenantId && OBJECT_ID_RE.test(filters.tenantId)) {
    query.tenantId = filters.tenantId;
  }
  if (filters.bookingStatus) {
    query.bookingStatus = filters.bookingStatus;
  }
  // Filter overlap rentang waktu untuk Calendar Timeline!
  if (filters.from && filters.to) {
    query.checkInAt = mongoose.trusted({ $lt: filters.to });
    query.checkOutAt = mongoose.trusted({ $gt: filters.from });
  } else if (filters.from) {
    query.checkOutAt = mongoose.trusted({ $gte: filters.from });
  } else if (filters.to) {
    query.checkInAt = mongoose.trusted({ $lte: filters.to });
  }

  const limit = Math.min(Math.max(filters.limit ?? 200, 1), 500);
  const docs = await RentalTransaction.find(query)
    .sort({ checkInAt: -1 })
    .limit(limit)
    .lean();

  return docs.map(toPublicRental);
}

export async function getRental(workspace: WorkspaceContext, rentalId: string) {
  if (!OBJECT_ID_RE.test(rentalId)) throw notFound();
  const doc = await RentalTransaction.findOne({
    _id: rentalId,
    workspaceId: workspace.id,
  }).lean();
  if (!doc) throw notFound();
  assertPropertyAccess(workspace, doc.propertyId.toString());
  return toPublicRental(doc);
}
