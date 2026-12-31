import { z } from 'zod';

import { TENANT_STATUSES } from '../models/tenant.js';

export const createTenantBody = z.strictObject({
  displayName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .refine((v) => v === '' || z.email().safeParse(v).success, 'Format email tidak valid')
    .optional(),
  notes: z.string().trim().max(1000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});

export const updateTenantBody = z
  .strictObject({
    displayName: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().max(40).optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(254)
      .refine((v) => v === '' || z.email().safeParse(v).success, 'Format email tidak valid')
      .optional(),
    notes: z.string().trim().max(1000).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    status: z.enum(TENANT_STATUSES).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Minimal satu field harus diubah',
  });

export type CreateTenantBody = z.infer<typeof createTenantBody>;
export type UpdateTenantBody = z.infer<typeof updateTenantBody>;
