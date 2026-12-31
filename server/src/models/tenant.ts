import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const TENANT_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const ACCOUNT_STATUSES = [
  'SETTLED',
  'OUTSTANDING',
  'CREDIT_BALANCE',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface TenantBalanceSummary {
  totalRoomRental: number;
  totalAddons: number;
  totalFees: number;
  totalDiscounts: number;
  totalCharges: number;
  totalPayments: number;
  totalRefunds: number;
  totalTips: number;
  outstandingBalance: number;
  creditBalance: number;
  depositHeld: number;
  accountStatus: AccountStatus;
}

export interface TenantFields {
  workspaceId: Types.ObjectId;
  /** Data Umum / Operasional — terpisah dari PII Vault (TenantPrivateProfile). */
  displayName: string;
  phone: string;
  email: string;
  notes: string;
  tags: string[];
  status: TenantStatus;
  hasPrivateProfile: boolean;
  /** Dinaikkan dalam MongoDB transaction untuk Tenant Ledger Lock anti race-condition. */
  ledgerRevision: number;
  nextSequenceNo: number;
  balanceSummary: TenantBalanceSummary;
  createdAt?: Date;
  updatedAt?: Date;
}

export type TenantDocument = HydratedDocument<TenantFields>;

const balanceSummarySchema = new mongoose.Schema<TenantBalanceSummary>(
  {
    totalRoomRental: { type: Number, default: 0 },
    totalAddons: { type: Number, default: 0 },
    totalFees: { type: Number, default: 0 },
    totalDiscounts: { type: Number, default: 0 },
    totalCharges: { type: Number, default: 0 },
    totalPayments: { type: Number, default: 0 },
    totalRefunds: { type: Number, default: 0 },
    totalTips: { type: Number, default: 0 },
    outstandingBalance: { type: Number, default: 0 },
    creditBalance: { type: Number, default: 0 },
    depositHeld: { type: Number, default: 0 },
    accountStatus: {
      type: String,
      enum: ACCOUNT_STATUSES,
      default: 'SETTLED',
    },
  },
  { _id: false },
);

const tenantSchema = new mongoose.Schema<TenantFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    displayName: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 254 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    tags: { type: [String], default: [] },
    status: {
      type: String,
      enum: TENANT_STATUSES,
      default: 'ACTIVE',
    },
    hasPrivateProfile: { type: Boolean, default: false },
    ledgerRevision: { type: Number, default: 0 },
    nextSequenceNo: { type: Number, default: 1 },
    balanceSummary: { type: balanceSummarySchema, default: () => ({}) },
  },
  { timestamps: true },
);

tenantSchema.index({ workspaceId: 1, status: 1, displayName: 1 });
tenantSchema.index({ workspaceId: 1, 'balanceSummary.accountStatus': 1 });
tenantSchema.index({ workspaceId: 1, phone: 1 });

export const Tenant = mongoose.model<TenantFields>('Tenant', tenantSchema);
