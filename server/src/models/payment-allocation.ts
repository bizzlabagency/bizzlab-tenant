import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const ALLOCATION_DIRECTIONS = ['APPLY', 'RELEASE'] as const;
export type AllocationDirection = (typeof ALLOCATION_DIRECTIONS)[number];

export interface PaymentAllocationFields {
  workspaceId: Types.ObjectId;
  tenantId: Types.ObjectId;
  direction: AllocationDirection;
  paymentId: Types.ObjectId | null;
  sourceLedgerEntryId: Types.ObjectId;
  targetLedgerEntryId: Types.ObjectId;
  rentalTransactionId: Types.ObjectId | null;
  amount: number;
  createdAt?: Date;
}

export type PaymentAllocationDocument = HydratedDocument<PaymentAllocationFields>;

const paymentAllocationSchema = new mongoose.Schema<PaymentAllocationFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      immutable: true,
    },
    direction: {
      type: String,
      enum: ALLOCATION_DIRECTIONS,
      required: true,
      immutable: true,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
      immutable: true,
    },
    sourceLedgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      required: true,
      immutable: true,
    },
    targetLedgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      required: true,
      immutable: true,
    },
    rentalTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },
    amount: { type: Number, required: true, min: 1, immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const reject = () => {
  throw new Error('PaymentAllocation bersifat append-only (immutable)');
};

paymentAllocationSchema.pre(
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
paymentAllocationSchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, reject);
paymentAllocationSchema.pre('save', function () {
  if (!this.isNew) reject();
});

paymentAllocationSchema.index({ workspaceId: 1, paymentId: 1 });
paymentAllocationSchema.index({ workspaceId: 1, targetLedgerEntryId: 1 });
paymentAllocationSchema.index({ workspaceId: 1, tenantId: 1, createdAt: 1 });

export const PaymentAllocation = mongoose.model<PaymentAllocationFields>(
  'PaymentAllocation',
  paymentAllocationSchema,
);
