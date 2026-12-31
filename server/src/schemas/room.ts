import { z } from 'zod';

import { ROOM_STATUSES } from '../models/room.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');
const facilitiesList = z.array(z.string().trim().min(1).max(60)).max(30);

export const createRoomTypeBody = z.strictObject({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional(),
  facilities: facilitiesList.optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export const updateRoomTypeBody = z
  .strictObject({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(500).optional(),
    facilities: facilitiesList.optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Minimal satu field harus diubah',
  });

export const createRoomBody = z.strictObject({
  roomCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9._-]{1,32}$/, 'Kode kamar 1-32 karakter (A-Z, 0-9, ., _, -)'),
  name: z.string().trim().min(1).max(100),
  roomTypeId: objectId.nullable().optional(),
  floor: z.string().trim().max(32).optional(),
  facilities: facilitiesList.optional(),
  operationalStatus: z.enum(ROOM_STATUSES).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const updateRoomBody = z
  .strictObject({
    roomCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9._-]{1,32}$/, 'Kode kamar 1-32 karakter (A-Z, 0-9, ., _, -)')
      .optional(),
    name: z.string().trim().min(1).max(100).optional(),
    roomTypeId: objectId.nullable().optional(),
    floor: z.string().trim().max(32).optional(),
    facilities: facilitiesList.optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Minimal satu field harus diubah',
  });

export const updateRoomStatusBody = z.strictObject({
  operationalStatus: z.enum(ROOM_STATUSES),
  notes: z.string().trim().max(500).optional(),
});

export type CreateRoomTypeBody = z.infer<typeof createRoomTypeBody>;
export type UpdateRoomTypeBody = z.infer<typeof updateRoomTypeBody>;
export type CreateRoomBody = z.infer<typeof createRoomBody>;
export type UpdateRoomBody = z.infer<typeof updateRoomBody>;
export type UpdateRoomStatusBody = z.infer<typeof updateRoomStatusBody>;
