import mongoose from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import { Property } from '../models/property.js';
import { RatePlan, type MonthlyRule } from '../models/rate-plan.js';
import { RentalTransaction } from '../models/rental-transaction.js';
import { Room } from '../models/room.js';
import { Tenant } from '../models/tenant.js';
import type { RunRecurringBillingBody } from '../schemas/release2.js';
import { AppError } from '../utils/app-error.js';
import { extendRental } from './rental-engine.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const DAY_MS = 86_400_000;

const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

/**
 * Menghitung tanggal check-out periode bulanan berikutnya dengan aman
 * (menangani akhir bulan seperti 31 Jan -> 28/29 Feb tanpa overflow ke Maret).
 */
export function computeNextMonthlyCheckOut(
  currentCheckOut: Date,
  durationValue: number,
  monthlyRule: MonthlyRule,
): Date {
  const step = Math.max(1, durationValue);
  if (monthlyRule === 'FIXED_30_DAYS') {
    return new Date(currentCheckOut.getTime() + step * 30 * DAY_MS);
  }

  const year = currentCheckOut.getUTCFullYear();
  const month = currentCheckOut.getUTCMonth();
  const day = currentCheckOut.getUTCDate();
  const targetMonthIndex = month + step;

  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(
    Date.UTC(targetYear, normalizedMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      normalizedMonth,
      clampedDay,
      currentCheckOut.getUTCHours(),
      currentCheckOut.getUTCMinutes(),
      currentCheckOut.getUTCSeconds(),
      currentCheckOut.getUTCMilliseconds(),
    ),
  );
}

export async function listDueRecurringRentals(
  workspace: WorkspaceContext,
  options: { propertyId?: string; leadDays?: number } = {},
) {
  const leadDays = Math.min(Math.max(options.leadDays ?? 3, 0), 14);
  const filter: Record<string, unknown> = {
    workspaceId: workspace.id,
    bookingStatus: 'CHECKED_IN',
    autoRenew: true,
  };

  if (options.propertyId) {
    if (!OBJECT_ID_RE.test(options.propertyId)) throw notFound();
    assertPropertyAccess(workspace, options.propertyId);
    filter.propertyId = new mongoose.Types.ObjectId(options.propertyId);
  } else if (workspace.assignedPropertyIds !== null) {
    filter.propertyId = mongoose.trusted({
      $in: workspace.assignedPropertyIds.map(
        (id) => new mongoose.Types.ObjectId(id),
      ),
    });
  }

  const horizon = new Date(Date.now() + leadDays * DAY_MS);
  filter.checkOutAt = mongoose.trusted({ $lte: horizon });

  const rentals = await RentalTransaction.find(filter)
    .sort({ checkOutAt: 1 })
    .limit(200)
    .lean();

  if (rentals.length === 0) return [];

  const roomIds = Array.from(new Set(rentals.map((r) => r.roomId.toString()))).map(
    (id) => new mongoose.Types.ObjectId(id),
  );
  const tenantIds = Array.from(
    new Set(rentals.map((r) => r.tenantId.toString())),
  ).map((id) => new mongoose.Types.ObjectId(id));
  const propertyIds = Array.from(
    new Set(rentals.map((r) => r.propertyId.toString())),
  ).map((id) => new mongoose.Types.ObjectId(id));
  const ratePlanIds = Array.from(
    new Set(
      rentals
        .map((r) => r.segments[r.segments.length - 1]?.ratePlanId?.toString())
        .filter((id): id is string => Boolean(id)),
    ),
  ).map((id) => new mongoose.Types.ObjectId(id));

  const [rooms, tenants, properties, ratePlans] = await Promise.all([
    Room.find({ _id: mongoose.trusted({ $in: roomIds }), workspaceId: workspace.id })
      .select('roomCode name')
      .lean(),
    Tenant.find({
      _id: mongoose.trusted({ $in: tenantIds }),
      workspaceId: workspace.id,
    })
      .select('displayName phone balanceSummary')
      .lean(),
    Property.find({
      _id: mongoose.trusted({ $in: propertyIds }),
      workspaceId: workspace.id,
    })
      .select('name code')
      .lean(),
    ratePlanIds.length > 0
      ? RatePlan.find({
          _id: mongoose.trusted({ $in: ratePlanIds }),
          workspaceId: workspace.id,
          isActive: true,
        }).lean()
      : Promise.resolve([]),
  ]);

  const roomMap = new Map(rooms.map((r) => [r._id.toString(), r]));
  const tenantMap = new Map(tenants.map((t) => [t._id.toString(), t]));
  const propMap = new Map(properties.map((p) => [p._id.toString(), p]));
  const planMap = new Map(ratePlans.map((p) => [p._id.toString(), p]));

  return rentals.map((r) => {
    const lastSeg = r.segments[r.segments.length - 1];
    const activePlan = lastSeg?.ratePlanId
      ? planMap.get(lastSeg.ratePlanId.toString()) ?? null
      : null;

    const monthlyRule: MonthlyRule = activePlan?.monthlyRule ?? 'CALENDAR_MONTH';
    const durationValue =
      activePlan?.durationValue ?? lastSeg?.durationValueSnapshot ?? 1;
    const nextCheckOutAt = computeNextMonthlyCheckOut(
      r.checkOutAt,
      durationValue,
      monthlyRule,
    );
    const estimatedAmount = activePlan?.basePrice ?? lastSeg?.unitPriceSnapshot ?? 0;

    const room = roomMap.get(r.roomId.toString());
    const tenant = tenantMap.get(r.tenantId.toString());
    const prop = propMap.get(r.propertyId.toString());

    return {
      rentalId: r._id.toString(),
      transactionCode: r.transactionCode,
      propertyId: r.propertyId.toString(),
      propertyName: prop?.name ?? '',
      roomId: r.roomId.toString(),
      roomCode: room?.roomCode ?? '',
      tenantId: r.tenantId.toString(),
      tenantName: tenant?.displayName ?? '',
      tenantPhone: tenant?.phone ?? '',
      currentCheckOutAt: r.checkOutAt,
      nextCheckOutAt,
      ratePlanId: activePlan ? activePlan._id.toString() : null,
      ratePlanName:
        activePlan?.name ?? lastSeg?.ratePlanNameSnapshot ?? 'Sewa Bulanan',
      estimatedAmount,
      isOverdue: r.checkOutAt.getTime() < Date.now(),
    };
  });
}

export async function runRecurringBilling(input: {
  workspace: WorkspaceContext;
  actorId: string;
  body: RunRecurringBillingBody;
}) {
  const { workspace, actorId, body } = input;

  if (workspace.role !== 'owner' && workspace.role !== 'admin') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Eksekusi penagihan bulanan otomatis hanya diizinkan untuk Owner atau Admin',
    );
  }

  let due = await listDueRecurringRentals(workspace, {
    propertyId: body.propertyId,
    leadDays: body.leadDays,
  });

  if (body.rentalIds && body.rentalIds.length > 0) {
    const allowed = new Set(body.rentalIds);
    due = due.filter((item) => allowed.has(item.rentalId));
  }

  const billed: Array<{
    rentalId: string;
    transactionCode: string;
    tenantName: string;
    roomCode: string;
    previousCheckOutAt: Date;
    newCheckOutAt: Date;
    chargedAmount: number;
  }> = [];

  const skipped: Array<{
    rentalId: string;
    transactionCode: string;
    tenantName: string;
    reason: string;
  }> = [];

  for (const item of due) {
    try {
      const extendBody = item.ratePlanId
        ? {
            newCheckOutAt: item.nextCheckOutAt.toISOString(),
            ratePlanId: item.ratePlanId,
            notes: `Perpanjangan bulanan otomatis (${item.ratePlanName})`,
          }
        : {
            newCheckOutAt: item.nextCheckOutAt.toISOString(),
            customRateName: item.ratePlanName,
            customBillingUnit: 'MONTHLY' as const,
            manualUnitPrice: item.estimatedAmount,
            manualOverrideReason: 'Recurring billing otomatis dari tarif segmen terakhir',
            notes: `Perpanjangan bulanan otomatis (${item.ratePlanName})`,
          };

      const res = await extendRental({
        workspace,
        rentalId: item.rentalId,
        actorId,
        body: extendBody,
      });

      const addedSeg = res.rental.segments[res.rental.segments.length - 1];
      billed.push({
        rentalId: item.rentalId,
        transactionCode: item.transactionCode,
        tenantName: item.tenantName,
        roomCode: item.roomCode,
        previousCheckOutAt: item.currentCheckOutAt,
        newCheckOutAt: new Date(res.rental.checkOutAt),
        chargedAmount: addedSeg?.subtotal ?? item.estimatedAmount,
      });
    } catch (err) {
      skipped.push({
        rentalId: item.rentalId,
        transactionCode: item.transactionCode,
        tenantName: item.tenantName,
        reason: err instanceof Error ? err.message : 'Gagal memperpanjang otomatis',
      });
    }
  }

  return {
    processedCount: due.length,
    billedCount: billed.length,
    skippedCount: skipped.length,
    billed,
    skipped,
  };
}
