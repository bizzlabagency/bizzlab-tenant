import { z } from 'zod';

import { CATALOG_CATEGORIES } from '../models/catalog-item.js';
import {
  BILLING_UNITS,
  DAILY_RULES,
  MONTHLY_RULES,
  RATE_PLAN_SCOPES,
} from '../models/rate-plan.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');
const timeHHMM = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam harus HH:MM (00:00 - 23:59)');

const idrAmount = z.number().int().min(0).max(1_000_000_000);

export const createRatePlanBody = z
  .strictObject({
    scope: z.enum(RATE_PLAN_SCOPES).default('PROPERTY'),
    targetId: objectId.nullable().optional(),
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500).optional(),
    billingUnit: z.enum(BILLING_UNITS),
    durationValue: z.number().int().min(1).max(3650).default(1),
    basePrice: idrAmount,
    dailyRule: z.enum(DAILY_RULES).optional(),
    monthlyRule: z.enum(MONTHLY_RULES).optional(),
    defaultCheckInTime: timeHHMM.nullable().optional(),
    defaultCheckOutTime: timeHHMM.nullable().optional(),
    lateFeePerHour: idrAmount.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.scope === 'PROPERTY' && data.targetId) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetId'],
        message: 'targetId harus kosong ketika scope adalah PROPERTY',
      });
    }
    if (data.scope !== 'PROPERTY' && !data.targetId) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetId'],
        message: 'targetId wajib diisi untuk scope ROOM_TYPE atau ROOM',
      });
    }
  });

export const updateRatePlanBody = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    durationValue: z.number().int().min(1).max(3650).optional(),
    basePrice: idrAmount.optional(),
    dailyRule: z.enum(DAILY_RULES).optional(),
    monthlyRule: z.enum(MONTHLY_RULES).optional(),
    defaultCheckInTime: timeHHMM.nullable().optional(),
    defaultCheckOutTime: timeHHMM.nullable().optional(),
    lateFeePerHour: idrAmount.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Minimal satu field harus diubah',
  });

export const createCatalogItemBody = z.strictObject({
  name: z.string().trim().min(1).max(120),
  category: z.enum(CATALOG_CATEGORIES),
  unitPrice: idrAmount,
  costPrice: idrAmount.optional(),
  unitLabel: z.string().trim().min(1).max(32).optional(),
  description: z.string().trim().max(500).optional(),
  trackStock: z.boolean().optional(),
  stockQuantity: z.number().int().min(0).max(1_000_000).optional(),
  lowStockThreshold: z.number().int().min(0).max(100_000).optional(),
});

export const updateCatalogItemBody = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    category: z.enum(CATALOG_CATEGORIES).optional(),
    unitPrice: idrAmount.optional(),
    costPrice: idrAmount.optional(),
    unitLabel: z.string().trim().min(1).max(32).optional(),
    description: z.string().trim().max(500).optional(),
    trackStock: z.boolean().optional(),
    lowStockThreshold: z.number().int().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Minimal satu field harus diubah',
  });

export type CreateRatePlanBody = z.infer<typeof createRatePlanBody>;
export type UpdateRatePlanBody = z.infer<typeof updateRatePlanBody>;
export type CreateCatalogItemBody = z.infer<typeof createCatalogItemBody>;
export type UpdateCatalogItemBody = z.infer<typeof updateCatalogItemBody>;
