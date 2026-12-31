import type {
  BillingUnit,
  DailyRule,
  MonthlyRule,
} from '../models/rate-plan.js';
import { AppError } from '../utils/app-error.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export interface RatePlanPricingSpec {
  name: string;
  billingUnit: BillingUnit;
  durationValue: number;
  basePrice: number;
  dailyRule: DailyRule;
  monthlyRule: MonthlyRule;
}

export interface ComputedRentalPricing {
  ratePlanNameSnapshot: string;
  billingUnitSnapshot: BillingUnit;
  durationValueSnapshot: number;
  unitCount: number;
  unitPriceSnapshot: number;
  subtotal: number;
  discountAmount: number;
  netAmount: number;
  durationHours: number;
}

function calendarMonthsDiff(start: Date, end: Date): number {
  let months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth());

  // Tambah 1 bulan jika tanggal/jam akhir melewati tanggal/jam mulai di bulan target
  const anchor = new Date(start.getTime());
  anchor.setUTCMonth(anchor.getUTCMonth() + months);
  if (end.getTime() > anchor.getTime()) {
    months += 1;
  }

  return Math.max(1, months);
}

function calendarNightsDiff(start: Date, end: Date): number {
  const startDay = Date.UTC(
    start.getUTCFullYear(),
    start.getUTCMonth(),
    start.getUTCDate(),
  );
  const endDay = Date.UTC(
    end.getUTCFullYear(),
    end.getUTCMonth(),
    end.getUTCDate(),
  );
  const diffDays = Math.round((endDay - startDay) / DAY_MS);
  return Math.max(1, diffDays);
}

/**
 * Mesin kalkulasi harga multi-durasi deterministik (integer IDR only).
 * Mendukung HOURLY, DAILY (ROLLING_24H & FIXED_CHECKOUT_TIME),
 * MONTHLY (CALENDAR_MONTH & FIXED_30_DAYS), dan CUSTOM.
 */
export function computeRentalPricing(input: {
  startAt: Date;
  endAt: Date;
  ratePlan: RatePlanPricingSpec | null;
  customRateName?: string;
  customBillingUnit?: BillingUnit;
  manualUnitPrice?: number;
  discountAmount?: number;
}): ComputedRentalPricing {
  const {
    startAt,
    endAt,
    ratePlan,
    customRateName,
    customBillingUnit,
    manualUnitPrice,
    discountAmount = 0,
  } = input;

  const diffMs = endAt.getTime() - startAt.getTime();
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    throw new AppError(
      400,
      'INVALID_DATE_RANGE',
      'Waktu check-out harus setelah waktu check-in',
    );
  }

  const durationHours = Math.ceil(diffMs / HOUR_MS);

  if (!ratePlan && manualUnitPrice === undefined) {
    throw new AppError(
      400,
      'RATE_PLAN_REQUIRED',
      'Pilih Rate Plan atau isi manualUnitPrice (khusus Owner/Admin)',
    );
  }

  const billingUnit: BillingUnit =
    ratePlan?.billingUnit ?? customBillingUnit ?? 'CUSTOM';
  const durationValue = ratePlan?.durationValue ?? 1;
  const ratePlanNameSnapshot =
    customRateName ?? ratePlan?.name ?? 'Tarif Custom';
  const unitPriceSnapshot = manualUnitPrice ?? ratePlan!.basePrice;

  let unitCount = 1;

  if (billingUnit === 'HOURLY') {
    unitCount = Math.max(1, Math.ceil(durationHours / durationValue));
  } else if (billingUnit === 'DAILY') {
    const days =
      ratePlan?.dailyRule === 'FIXED_CHECKOUT_TIME'
        ? calendarNightsDiff(startAt, endAt)
        : Math.max(1, Math.ceil(diffMs / DAY_MS));
    unitCount = Math.max(1, Math.ceil(days / durationValue));
  } else if (billingUnit === 'MONTHLY') {
    const months =
      ratePlan?.monthlyRule === 'FIXED_30_DAYS'
        ? Math.max(1, Math.ceil(diffMs / (30 * DAY_MS)))
        : calendarMonthsDiff(startAt, endAt);
    unitCount = Math.max(1, Math.ceil(months / durationValue));
  } else {
    unitCount = 1;
  }

  const subtotal = unitCount * unitPriceSnapshot;

  if (discountAmount < 0 || discountAmount > subtotal) {
    throw new AppError(
      400,
      'INVALID_DISCOUNT',
      'Diskon tidak boleh negatif atau melebihi subtotal sewa',
    );
  }

  const netAmount = subtotal - discountAmount;

  return {
    ratePlanNameSnapshot,
    billingUnitSnapshot: billingUnit,
    durationValueSnapshot: durationValue,
    unitCount,
    unitPriceSnapshot,
    subtotal,
    discountAmount,
    netAmount,
    durationHours,
  };
}
