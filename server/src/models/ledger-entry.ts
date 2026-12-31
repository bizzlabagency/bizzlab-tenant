import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const LEDGER_ENTRY_TYPES = [
  'RENTAL_CHARGE',
  'ADDON_CHARGE',
  'FEE_CHARGE',
  'PAYMENT',
  'DISCOUNT',
  'OVERPAYMENT_TIP',
  'REFUND',
  'DEBIT_ADJUSTMENT',
  'CREDIT_ADJUSTMENT',
  'REVERSAL',
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];

export const LEDGER_DIRECTIONS = ['DEBIT', 'CREDIT'] as const;
export type LedgerDirection = (typeof LEDGER_DIRECTIONS)[number];

export const LEDGER_CATEGORIES = [
  'ROOM_RENTAL',
  'FOOD_AND_BEVERAGE',
  'TOILETRIES',
  'LAUNDRY',
  'RENTAL_ITEM',
  'LATE_FEE',
  'ADDITIONAL_CHARGE',
  'DISCOUNT',
  'PAYMENT',
  'OVERPAYMENT_TIP',
  'REFUND',
  'ADJUSTMENT',
  'REVERSAL',
  'OTHER',
] as const;
export type LedgerCategory = (typeof LEDGER_CATEGORIES)[number];

export interface LedgerLineItem {
  catalogItemId: Types.ObjectId | null;
  nameSnapshot: string;
  qty: number;
  unitPriceSnapshot: number;
  subtotal: number;
}

export interface LedgerEntryFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  tenantId: Types.ObjectId;
  sequenceNo: number;
  entryDate: Date;
  entryType: LedgerEntryType;
  direction: LedgerDirection;
  category: LedgerCategory;
  description: string;
  amount: number;
  runningBalanceAfter: number;
  rentalTransactionId: Types.ObjectId | null;
  segmentId: string | null;
  paymentId: Types.ObjectId | null;
  reversedEntryId: Types.ObjectId | null;
  lineItems: LedgerLineItem[];
  notes: string;
  createdBy: Types.ObjectId;
  createdAt?: Date;
}

export type LedgerEntryDocument = HydratedDocument<LedgerEntryFields>;

const lineItemSchema = new mongoose.Schema<LedgerLineItem>(
  {
    catalogItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CatalogItem',
      default: null,
      immutable: true,
    },
    nameSnapshot: { type: String, required: true, immutable: true },
    qty: { type: Number, required: true, min: 1, immutable: true },
    unitPriceSnapshot: { type: Number, required: true, min: 0, immutable: true },
    subtotal: { type: Number, required: true, min: 0, immutable: true },
  },
  { _id: false },
);

const ledgerEntrySchema = new mongoose.Schema<LedgerEntryFields>(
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
    sequenceNo: { type: Number, required: true, min: 1, immutable: true },
    entryDate: { type: Date, required: true, immutable: true },
    entryType: {
      type: String,
      enum: LEDGER_ENTRY_TYPES,
      required: true,
      immutable: true,
    },
    direction: {
      type: String,
      enum: LEDGER_DIRECTIONS,
      required: true,
      immutable: true,
    },
    category: {
      type: String,
      enum: LEDGER_CATEGORIES,
      required: true,
      immutable: true,
    },
    description: { type: String, required: true, trim: true, maxlength: 300, immutable: true },
    amount: { type: Number, required: true, min: 1, immutable: true },
    runningBalanceAfter: { type: Number, required: true, immutable: true },
    rentalTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },
    segmentId: { type: String, default: null, immutable: true },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
      immutable: true,
    },
    reversedEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      default: null,
      immutable: true,
    },
    lineItems: { type: [lineItemSchema], default: [], immutable: true },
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
  throw new Error('LedgerEntry bersifat append-only (immutable)');
};

ledgerEntrySchema.pre(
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
ledgerEntrySchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, reject);
ledgerEntrySchema.pre('save', function () {
  if (!this.isNew) reject();
});

ledgerEntrySchema.index({ workspaceId: 1, tenantId: 1, sequenceNo: 1 }, { unique: true });
ledgerEntrySchema.index({ workspaceId: 1, tenantId: 1, entryDate: 1, sequenceNo: 1 });
ledgerEntrySchema.index({ workspaceId: 1, propertyId: 1, entryDate: -1 });
ledgerEntrySchema.index({ workspaceId: 1, reversedEntryId: 1 });
ledgerEntrySchema.index({ workspaceId: 1, rentalTransactionId: 1 });

export const LedgerEntry = mongoose.model<LedgerEntryFields>(
  'LedgerEntry',
  ledgerEntrySchema,
);
