import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const PAYMENT_METHODS = [
  'CASH',
  'QRIS',
  'BANK_TRANSFER',
  'DEPOSIT_TRANSFER',
  'OTHER',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const ALLOCATION_MODES = ['AUTO_FIFO', 'MANUAL'] as const;
export type AllocationMode = (typeof ALLOCATION_MODES)[number];

export const OVERPAYMENT_HANDLINGS = ['NONE', 'TIP', 'CREDIT_BALANCE'] as const;
export type OverpaymentHandling = (typeof OVERPAYMENT_HANDLINGS)[number];

export interface PaymentFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  tenantId: Types.ObjectId;
  receiptCode: string;
  amount: number;
  method: PaymentMethod;
  externalRef: string;
  paidAt: Date;
  allocationMode: AllocationMode;
  overpaymentHandling: OverpaymentHandling;
  overpaymentAmount: number;
  ledgerEntryId: Types.ObjectId;
  tipLedgerEntryId: Types.ObjectId | null;
  proofFileKey: string | null;
  proofMime: string | null;
  notes: string;
  createdBy: Types.ObjectId;
  createdAt?: Date;
}

export type PaymentDocument = HydratedDocument<PaymentFields>;

const paymentSchema = new mongoose.Schema<PaymentFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    propertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: true,
      immutable: true,
    },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      immutable: true,
    },
    receiptCode: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
    },
    amount: { type: Number, required: true, min: 1, immutable: true },
    method: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
      immutable: true,
    },
    externalRef: { type: String, default: '', trim: true, maxlength: 120, immutable: true },
    paidAt: { type: Date, required: true, immutable: true },
    allocationMode: {
      type: String,
      enum: ALLOCATION_MODES,
      required: true,
      immutable: true,
    },
    overpaymentHandling: {
      type: String,
      enum: OVERPAYMENT_HANDLINGS,
      default: 'NONE',
      immutable: true,
    },
    overpaymentAmount: { type: Number, default: 0, min: 0, immutable: true },
    ledgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      required: true,
      immutable: true,
    },
    tipLedgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      default: null,
      immutable: true,
    },
    proofFileKey: { type: String, default: null, immutable: true },
    proofMime: { type: String, default: null, immutable: true },
    notes: { type: String, default: '', trim: true, maxlength: 1000, immutable: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const reject = () => {
  throw new Error('Payment bersifat append-only (immutable)');
};

paymentSchema.pre(
  [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'replaceOne',
    'findOneAndReplace',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
  ],
  { document: false, query: true },
  reject,
);
paymentSchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, reject);
paymentSchema.pre('save', function () {
  if (!this.isNew) reject();
});

paymentSchema.index({ workspaceId: 1, receiptCode: 1 }, { unique: true });
paymentSchema.index({ workspaceId: 1, tenantId: 1, paidAt: -1 });
paymentSchema.index({ workspaceId: 1, propertyId: 1, paidAt: -1 });

export const Payment = mongoose.model<PaymentFields>('Payment', paymentSchema);
