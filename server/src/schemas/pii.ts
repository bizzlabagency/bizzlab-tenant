import { z } from 'zod';

import { ID_TYPES } from '../models/tenant-private-profile.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');
const dobPattern = /^\d{4}-\d{2}-\d{2}$/;

export const createRegistrationLinkBody = z.strictObject({
  propertyId: objectId,
  ttlHours: z.number().int().min(1).max(72).default(24),
});

export const privateProfileBody = z.strictObject({
  fullLegalName: z.string().trim().min(2).max(150),
  idType: z.enum(ID_TYPES),
  idNumber: z.string().trim().min(4).max(64),
  address: z.string().trim().max(500).optional(),
  dateOfBirth: z
    .string()
    .regex(dobPattern, 'Format tanggal lahir harus YYYY-MM-DD')
    .nullable()
    .optional(),
  emergencyContactName: z.string().trim().max(120).optional(),
  emergencyContactPhone: z.string().trim().max(40).optional(),
  /** Opsional: base64 file KTP (JPEG/PNG/WEBP/PDF, maks 5 MB). */
  idDocumentBase64: z.string().min(16).max(7_500_000).optional(),
});

export type CreateRegistrationLinkBody = z.infer<
  typeof createRegistrationLinkBody
>;
export type PrivateProfileBody = z.infer<typeof privateProfileBody>;
