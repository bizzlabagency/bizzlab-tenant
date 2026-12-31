import mongoose, { type HydratedDocument, type Types } from 'mongoose';

import { PAYMENT_METHODS, type PaymentMethod } from './payment.js';

export const DEPOSIT_EVENT_TYPES = [
  'COLLECTED',
  'REFUNDED',
  'APPLIED_TO_LEDGER',
  'FORFEITED',
] as const;
export type DepositEventType = (typeof DEPOSIT_EVENT_TYPES)[number];

export interface DepositLedgerFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  tenantId: Types.ObjectId;
  rentalTransactionId: Types.ObjectId | null;
  depositCode: string;
  eventType: DepositEventType;
  amount: number;
  method: PaymentMethod;
  linkedPaymentId: Types.ObjectId | null;
  eventDate: Date;
  notes: string;
  createdBy: Types.ObjectId;
  createdAt?: Date;
}

export type DepositLedgerDocument = HydratedDocument<DepositLedgerFields>;

const depositLedgerSchema = new mongoose.Schema<DepositLedgerFields>(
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
    rentalTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },
    depositCode: { type: String, required: true, immutable: true },
    eventType: {
      type: String,
      enum: DEPOSIT_EVENT_TYPES,
      required: true,
      immutable: true,
    },
    amount: { type: Number, required: true, min: 1, immutable: true },
    method: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
      immutable: true,
    },
    linkedPaymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
      immutable: true,
    },
    eventDate: { type: Date, required: true, immutable: true },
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
  throw new Error('DepositLedger bersifat append-only (immutable)');
};

depositLedgerSchema.pre(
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
depositLedgerSchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, reject);
depositLedgerSchema.pre('save', function () {
  if (!this.isNew) reject();
});

depositLedgerSchema.index({ workspaceId: 1, depositCode: 1 }, { unique: true });
depositLedgerSchema.index({ workspaceId: 1, tenantId: 1, eventDate: -1 });

export const DepositLedger = mongoose.model<DepositLedgerFields>(
  'DepositLedger',
  depositLedgerSchema,
);
