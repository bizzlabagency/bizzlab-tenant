import { z } from 'zod';

const timeHHMM = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam harus HH:MM (00:00 - 23:59)');

const propertySettingsSchema = z
  .strictObject({
    defaultCheckInTime: timeHHMM.optional(),
    defaultCheckOutTime: timeHHMM.optional(),
    lateCheckoutGraceMinutes: z.number().int().min(0).max(720).optional(),
    defaultTurnoverBufferMinutes: z.number().int().min(0).max(720).optional(),
    allowStaffCheckOutWithDebt: z.boolean().optional(),
  })
  .optional();

export const createPropertyBody = z.strictObject({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,16}$/, 'Kode properti 2-16 karakter (A-Z, 0-9, -, _)'),
  address: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(40).optional(),
  timezone: z.string().trim().min(3).max(64).optional(),
  currency: z.string().trim().toUpperCase().length(3).optional(),
  settings: propertySettingsSchema,
});

export const updatePropertyBody = z
  .strictObject({
    name: z.string().trim().min(2).max(120).optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,16}$/, 'Kode properti 2-16 karakter (A-Z, 0-9, -, _)')
      .optional(),
    address: z.string().trim().max(500).optional(),
    phone: z.string().trim().max(40).optional(),
    timezone: z.string().trim().min(3).max(64).optional(),
    isActive: z.boolean().optional(),
    settings: propertySettingsSchema,
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diubah',
  });

export type CreatePropertyBody = z.infer<typeof createPropertyBody>;
export type UpdatePropertyBody = z.infer<typeof updatePropertyBody>;
