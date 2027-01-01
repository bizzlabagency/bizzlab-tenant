import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const STOCK_MOVEMENT_TYPES = [
  'RESTOCK',
  'SALE_DEDUCTION',
  'REVERSAL_RESTORE',
  'ADJUSTMENT',
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export interface StockMovementFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  catalogItemId: Types.ObjectId;
  movementType: StockMovementType;
  quantityDelta: number;
  stockAfter: number;
  unitCostSnapshot: number;
  linkedLedgerEntryId: Types.ObjectId | null;
  linkedExpenseId: Types.ObjectId | null;
  notes: string;
  createdBy: Types.ObjectId;
  createdAt?: Date;
}

export type StockMovementDocument = HydratedDocument<StockMovementFields>;

const stockMovementSchema = new mongoose.Schema<StockMovementFields>(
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
    catalogItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CatalogItem',
      required: true,
      immutable: true,
    },
    movementType: {
      type: String,
      enum: STOCK_MOVEMENT_TYPES,
      required: true,
      immutable: true,
    },
    quantityDelta: { type: Number, required: true, immutable: true },
    stockAfter: { type: Number, required: true, min: 0, immutable: true },
    unitCostSnapshot: { type: Number, default: 0, min: 0, immutable: true },
    linkedLedgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      default: null,
      immutable: true,
    },
    linkedExpenseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Expense',
      default: null,
      immutable: true,
    },
    notes: { type: String, default: '', trim: true, maxlength: 500, immutable: true },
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
  throw new Error('StockMovement bersifat append-only (immutable)');
};
stockMovementSchema.pre(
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
stockMovementSchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, reject);
stockMovementSchema.pre('save', function () {
  if (!this.isNew) reject();
});

stockMovementSchema.index({ workspaceId: 1, catalogItemId: 1, createdAt: -1 });
stockMovementSchema.index({ workspaceId: 1, propertyId: 1, createdAt: -1 });

export const StockMovement = mongoose.model<StockMovementFields>(
  'StockMovement',
  stockMovementSchema,
);
