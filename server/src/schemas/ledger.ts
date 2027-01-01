import { z } from 'zod';

import { LEDGER_CATEGORIES } from '../models/ledger-entry.js';
import { ALLOCATION_MODES, PAYMENT_METHODS } from '../models/payment.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');
const positiveIdr = z.number().int().min(1).max(1_000_000_000);
const nonNegativeIdr = z.number().int().min(0).max(1_000_000_000);
const isoDate = z.iso.datetime({ offset: true }).optional();

const addonLineItemSchema = z
  .strictObject({
    catalogItemId: objectId.optional(),
    customName: z.string().trim().min(1).max(120).optional(),
    unitPrice: nonNegativeIdr.optional(),
    qty: z.number().int().min(1).max(1000).default(1),
  })
  .superRefine((item, ctx) => {
    if (!item.catalogItemId && (!item.customName || item.unitPrice === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Isi catalogItemId atau (customName dan unitPrice) untuk item custom',
      });
    }
  });

export const postAddonChargeBody = z.strictObject({
  propertyId: objectId,
  rentalTransactionId: objectId.nullable().optional(),
  category: z
    .enum([
      'FOOD_AND_BEVERAGE',
      'TOILETRIES',
      'LAUNDRY',
      'RENTAL_ITEM',
      'ADDITIONAL_CHARGE',
      'OTHER',
    ])
    .optional(),
  description: z.string().trim().min(1).max(300).optional(),
  entryDate: isoDate,
  lineItems: z.array(addonLineItemSchema).min(1).max(50),
  notes: z.string().trim().max(1000).optional(),
});

export const postAdjustmentBody = z.strictObject({
  propertyId: objectId,
  rentalTransactionId: objectId.nullable().optional(),
  targetLedgerEntryId: objectId.nullable().optional(),
  entryType: z.enum(['DISCOUNT', 'FEE_CHARGE', 'DEBIT_ADJUSTMENT', 'CREDIT_ADJUSTMENT']),
  category: z.enum(LEDGER_CATEGORIES).optional(),
  description: z.string().trim().min(2).max(300),
  amount: positiveIdr,
  entryDate: isoDate,
  notes: z.string().trim().max(1000).optional(),
});

export const recordPaymentBody = z
  .strictObject({
    propertyId: objectId,
    amount: positiveIdr,
    method: z.enum(['CASH', 'QRIS', 'BANK_TRANSFER', 'OTHER']),
    externalRef: z.string().trim().max(120).optional(),
    paidAt: isoDate,
    allocationMode: z.enum(ALLOCATION_MODES).default('AUTO_FIFO'),
    manualAllocations: z
      .array(
        z.strictObject({
          targetLedgerEntryId: objectId,
          amount: positiveIdr,
        }),
      )
      .max(100)
      .optional(),
    overpaymentHandling: z.enum(['TIP', 'CREDIT_BALANCE']).optional(),
    notes: z.string().trim().max(1000).optional(),
    proofFileBase64: z.string().max(7_200_000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.allocationMode === 'MANUAL') {
      if (!data.manualAllocations || data.manualAllocations.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['manualAllocations'],
          message: 'manualAllocations wajib diisi saat allocationMode=MANUAL',
        });
      }
    }
  });

export const reverseLedgerEntryBody = z.strictObject({
  reason: z.string().trim().min(3, 'Alasan pembatalan/reversal wajib diisi').max(500),
});

export const recordRefundBody = z.strictObject({
  propertyId: objectId,
  amount: positiveIdr,
  method: z.enum(['CASH', 'QRIS', 'BANK_TRANSFER', 'OTHER']),
  description: z.string().trim().min(2).max(300).optional(),
  entryDate: isoDate,
  notes: z.string().trim().max(1000).optional(),
});

export const collectDepositBody = z.strictObject({
  propertyId: objectId,
  rentalTransactionId: objectId.nullable().optional(),
  amount: positiveIdr,
  method: z.enum(['CASH', 'QRIS', 'BANK_TRANSFER', 'OTHER']),
  eventDate: isoDate,
  notes: z.string().trim().max(1000).optional(),
});

export const releaseDepositBody = z.strictObject({
  propertyId: objectId,
  rentalTransactionId: objectId.nullable().optional(),
  amount: positiveIdr,
  method: z.enum(PAYMENT_METHODS).optional(),
  eventDate: isoDate,
  notes: z.string().trim().max(1000).optional(),
});

export type PostAddonChargeBody = z.infer<typeof postAddonChargeBody>;
export type PostAdjustmentBody = z.infer<typeof postAdjustmentBody>;
export type RecordPaymentBody = z.infer<typeof recordPaymentBody>;
export type ReverseLedgerEntryBody = z.infer<typeof reverseLedgerEntryBody>;
export type RecordRefundBody = z.infer<typeof recordRefundBody>;
export type CollectDepositBody = z.infer<typeof collectDepositBody>;
export type ReleaseDepositBody = z.infer<typeof releaseDepositBody>;
