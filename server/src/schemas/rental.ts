import { z } from 'zod';

import { BILLING_UNITS } from '../models/rate-plan.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');
const isoDateTime = z.iso.datetime({ offset: true });
const nonNegativeIdr = z.number().int().min(0).max(1_000_000_000);
const positiveIdr = z.number().int().min(1).max(1_000_000_000);

export const quoteRentalBody = z.strictObject({
  propertyId: objectId,
  roomId: objectId,
  ratePlanId: objectId.nullable().optional(),
  checkInAt: isoDateTime,
  checkOutAt: isoDateTime,
  excludeRentalId: objectId.optional(),
  customRateName: z.string().trim().min(1).max(100).optional(),
  customBillingUnit: z.enum(BILLING_UNITS).optional(),
  manualUnitPrice: nonNegativeIdr.optional(),
  discountAmount: nonNegativeIdr.optional(),
});

export const createRentalBody = z.strictObject({
  propertyId: objectId,
  roomId: objectId,
  tenantId: objectId,
  ratePlanId: objectId.nullable().optional(),
  bookingDate: isoDateTime.optional(),
  checkInAt: isoDateTime,
  checkOutAt: isoDateTime,
  checkInImmediately: z.boolean().default(false),
  autoRenew: z.boolean().default(false),
  customRateName: z.string().trim().min(1).max(100).optional(),
  customBillingUnit: z.enum(BILLING_UNITS).optional(),
  manualUnitPrice: nonNegativeIdr.optional(),
  manualOverrideReason: z.string().trim().max(300).optional(),
  discountAmount: nonNegativeIdr.optional(),
  notes: z.string().trim().max(1000).optional(),
  initialPayment: z
    .strictObject({
      amount: positiveIdr,
      method: z.enum(['CASH', 'QRIS', 'BANK_TRANSFER', 'OTHER']),
      externalRef: z.string().trim().max(120).optional(),
      overpaymentHandling: z.enum(['TIP', 'CREDIT_BALANCE']).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .optional(),
});

export const checkInRentalBody = z.strictObject({
  actualCheckInAt: isoDateTime.optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const extendRentalBody = z.strictObject({
  newCheckOutAt: isoDateTime,
  ratePlanId: objectId.nullable().optional(),
  customRateName: z.string().trim().min(1).max(100).optional(),
  customBillingUnit: z.enum(BILLING_UNITS).optional(),
  manualUnitPrice: nonNegativeIdr.optional(),
  manualOverrideReason: z.string().trim().max(300).optional(),
  discountAmount: nonNegativeIdr.optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const checkOutRentalBody = z.strictObject({
  actualCheckOutAt: isoDateTime.optional(),
  nextRoomStatus: z.enum(['CLEANING', 'AVAILABLE']).default('CLEANING'),
  notes: z.string().trim().max(1000).optional(),
});

export const addLateFeeBody = z.strictObject({
  amount: positiveIdr,
  description: z.string().trim().min(2).max(300).optional(),
  entryDate: isoDateTime.optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const cancelRentalBody = z.strictObject({
  reason: z.string().trim().min(3, 'Alasan pembatalan wajib diisi').max(500),
  cancellationFee: nonNegativeIdr.optional(),
});

export type QuoteRentalBody = z.infer<typeof quoteRentalBody>;
export type CreateRentalBody = z.infer<typeof createRentalBody>;
export type CheckInRentalBody = z.infer<typeof checkInRentalBody>;
export type ExtendRentalBody = z.infer<typeof extendRentalBody>;
export type CheckOutRentalBody = z.infer<typeof checkOutRentalBody>;
export type AddLateFeeBody = z.infer<typeof addLateFeeBody>;
export type CancelRentalBody = z.infer<typeof cancelRentalBody>;
