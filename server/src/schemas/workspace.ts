import { z } from 'zod';

import { ROLES } from '../models/membership.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');

export const workspaceBody = z.strictObject({
  name: z.string().trim().min(2).max(100),
});

export type WorkspaceBody = z.infer<typeof workspaceBody>;

export const memberAccessBody = z.strictObject({
  role: z.enum(ROLES),
  assignedPropertyIds: z.array(objectId).max(100).nullable().optional(),
});

export type MemberAccessBody = z.infer<typeof memberAccessBody>;
