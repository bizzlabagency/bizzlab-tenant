import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const EXPENSE_CATEGORIES = [
  'UTILITIES',
  'INTERNET',
  'RESTOCK_INVENTORY',
  'MAINTENANCE',
  'SALARY',
  'SUPPLIES',
  'TAX_LICENSE',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_METHODS = [
  'CASH',
  'QRIS',
  'BANK_TRANSFER',
  'OTHER',
] as const;
export type ExpenseMethod = (typeof EXPENSE_METHODS)[number];

export const EXPENSE_STATUSES = ['RECORDED', 'VOIDED'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export interface ExpenseFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  expenseCode: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  method: ExpenseMethod;
  expenseDate: Date;
  vendor: string;
  notes: string;
  proofFileKey: string | null;
  proofMime: string | null;
  status: ExpenseStatus;
  voidedAt: Date | null;
  voidReason: string;
  voidedBy: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export type ExpenseDocument = HydratedDocument<ExpenseFields>;

const expenseSchema = new mongoose.Schema<ExpenseFields>(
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
    expenseCode: { type: String, required: true, trim: true, immutable: true },
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
      immutable: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
      immutable: true,
    },
    amount: { type: Number, required: true, min: 1, immutable: true },
    method: {
      type: String,
      enum: EXPENSE_METHODS,
      required: true,
      immutable: true,
    },
    expenseDate: { type: Date, required: true, immutable: true },
    vendor: { type: String, default: '', trim: true, maxlength: 120, immutable: true },
    notes: { type: String, default: '', trim: true, maxlength: 1000, immutable: true },
    proofFileKey: { type: String, default: null, immutable: true },
    proofMime: { type: String, default: null, immutable: true },
    status: {
      type: String,
      enum: EXPENSE_STATUSES,
      default: 'RECORDED',
    },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, default: '', trim: true, maxlength: 500 },
    voidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
  },
  { timestamps: true },
);

// Pengeluaran tidak boleh hard-delete; hanya boleh di-void oleh Owner/Admin.
const rejectDelete = () => {
  throw new Error('Expense tidak boleh dihapus (gunakan void)');
};
expenseSchema.pre(
  ['deleteOne', 'deleteMany', 'findOneAndDelete'],
  { document: false, query: true },
  rejectDelete,
);
expenseSchema.pre('deleteOne', { document: true, query: false }, rejectDelete);

expenseSchema.index({ workspaceId: 1, expenseCode: 1 }, { unique: true });
expenseSchema.index({ workspaceId: 1, propertyId: 1, status: 1, expenseDate: -1 });
expenseSchema.index({ workspaceId: 1, category: 1, expenseDate: -1 });

export const Expense = mongoose.model<ExpenseFields>('Expense', expenseSchema);
