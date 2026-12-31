import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const ID_TYPES = ['KTP', 'SIM', 'PASSPORT', 'OTHER'] as const;
export type IdType = (typeof ID_TYPES)[number];

export const PII_SUBMISSION_SOURCES = [
  'STAFF_ADMIN',
  'SELF_REGISTRATION',
] as const;
export type PiiSubmissionSource = (typeof PII_SUBMISSION_SOURCES)[number];

/**
 * Koleksi terpisah khusus Data Pribadi (PII Vault) — opsional per tenant.
 * Seluruh field sensitif disimpan dalam bentuk terenkripsi AES-256-GCM.
 */
export interface TenantPrivateProfileFields {
  workspaceId: Types.ObjectId;
  tenantId: Types.ObjectId;
  fullLegalNameEnc: string;
  idType: IdType;
  idNumberEnc: string;
  idNumberMasked: string;
  addressEnc: string;
  dateOfBirth: string | null;
  emergencyContactNameEnc: string;
  emergencyContactPhoneEnc: string;
  idDocumentFileKey: string | null;
  idDocumentMime: string | null;
  submittedVia: PiiSubmissionSource;
  submittedAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export type TenantPrivateProfileDocument =
  HydratedDocument<TenantPrivateProfileFields>;

const tenantPrivateProfileSchema =
  new mongoose.Schema<TenantPrivateProfileFields>(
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
      fullLegalNameEnc: { type: String, required: true },
      idType: { type: String, enum: ID_TYPES, required: true },
      idNumberEnc: { type: String, required: true },
      idNumberMasked: { type: String, required: true, maxlength: 32 },
      addressEnc: { type: String, default: '' },
      dateOfBirth: { type: String, default: null, maxlength: 16 },
      emergencyContactNameEnc: { type: String, default: '' },
      emergencyContactPhoneEnc: { type: String, default: '' },
      idDocumentFileKey: { type: String, default: null },
      idDocumentMime: { type: String, default: null },
      submittedVia: {
        type: String,
        enum: PII_SUBMISSION_SOURCES,
        required: true,
      },
      submittedAt: { type: Date, required: true },
    },
    { timestamps: true },
  );

tenantPrivateProfileSchema.index(
  { workspaceId: 1, tenantId: 1 },
  { unique: true },
);

export const TenantPrivateProfile = mongoose.model<TenantPrivateProfileFields>(
  'TenantPrivateProfile',
  tenantPrivateProfileSchema,
);
