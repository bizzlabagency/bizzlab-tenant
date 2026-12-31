import mongoose, { type HydratedDocument, type Types } from 'mongoose';

/**
 * Token sekali pakai (Single-Use) untuk fitur "Tombol Daftar Pribadi" opsional oleh tenant.
 * Hanya menyimpan HMAC-SHA256 hash — token mentah tidak pernah disimpan di database.
 */
export interface TenantRegistrationTokenFields {
  workspaceId: Types.ObjectId;
  tenantId: Types.ObjectId;
  propertyId: Types.ObjectId;
  tokenHash: string;
  createdBy: Types.ObjectId;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  createdAt?: Date;
}

export type TenantRegistrationTokenDocument =
  HydratedDocument<TenantRegistrationTokenFields>;

const tenantRegistrationTokenSchema =
  new mongoose.Schema<TenantRegistrationTokenFields>(
    {
      workspaceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true,
      },
      tenantId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tenant',
        required: true,
      },
      propertyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Property',
        required: true,
      },
      tokenHash: { type: String, required: true, unique: true },
      createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
      expiresAt: { type: Date, required: true },
      usedAt: { type: Date, default: null },
      revokedAt: { type: Date, default: null },
    },
    { timestamps: { createdAt: true, updatedAt: false } },
  );

tenantRegistrationTokenSchema.index({ workspaceId: 1, tenantId: 1, createdAt: -1 });
tenantRegistrationTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const TenantRegistrationToken =
  mongoose.model<TenantRegistrationTokenFields>(
    'TenantRegistrationToken',
    tenantRegistrationTokenSchema,
  );
