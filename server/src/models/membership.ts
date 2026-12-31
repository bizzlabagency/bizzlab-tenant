import mongoose, { type Types } from 'mongoose';

export const ROLES = ['owner', 'admin', 'staff', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export interface MembershipFields {
  workspaceId: Types.ObjectId;
  userId: Types.ObjectId;
  role: Role;
  /** null = akses semua properti dalam workspace. Daftar ObjectId = dibatasi properti tertentu (staff/viewer). */
  assignedPropertyIds: Types.ObjectId[] | null;
}

const membershipSchema = new mongoose.Schema<MembershipFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: { type: String, enum: ROLES, required: true },
    assignedPropertyIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: null,
    },
  },
  { timestamps: true },
);

membershipSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });

export const Membership = mongoose.model<MembershipFields>(
  'Membership',
  membershipSchema,
);
