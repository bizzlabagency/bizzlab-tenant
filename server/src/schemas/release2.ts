import { z } from 'zod';

import { EXPENSE_CATEGORIES, EXPENSE_METHODS } from '../models/expense.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');
const positiveIdr = z.number().int().min(1).max(1_000_000_000);
const isoDate = z.iso.datetime({ offset: true }).optional();

export const createExpenseBody = z.strictObject({
  propertyId: objectId,
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().min(2).max(300),
  amount: positiveIdr,
  method: z.enum(EXPENSE_METHODS),
  expenseDate: isoDate,
  vendor: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
  proofFileBase64: z.string().max(7_200_000).optional(),
});

export const voidExpenseBody = z.strictObject({
  reason: z.string().trim().min(3, 'Alasan pembatalan wajib diisi').max(500),
});

export const stockAdjustmentBody = z.strictObject({
  movementType: z.enum(['RESTOCK', 'ADJUSTMENT']),
  quantityDelta: z
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((v) => v !== 0, 'Jumlah perubahan stok tidak boleh 0'),
  unitCost: z.number().int().min(0).max(1_000_000_000).optional(),
  recordAsExpense: z.boolean().default(false),
  expenseMethod: z.enum(EXPENSE_METHODS).optional(),
  vendor: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const runRecurringBillingBody = z.strictObject({
  propertyId: objectId.optional(),
  leadDays: z.number().int().min(0).max(14).default(3),
  rentalIds: z.array(objectId).max(100).optional(),
});

export type CreateExpenseBody = z.infer<typeof createExpenseBody>;
export type VoidExpenseBody = z.infer<typeof voidExpenseBody>;
export type StockAdjustmentBody = z.infer<typeof stockAdjustmentBody>;
export type RunRecurringBillingBody = z.infer<typeof runRecurringBillingBody>;
