import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const CATALOG_CATEGORIES = [
  'FOOD_AND_BEVERAGE',
  'TOILETRIES',
  'LAUNDRY',
  'RENTAL_ITEM',
  'OTHER',
] as const;

export type CatalogCategory = (typeof CATALOG_CATEGORIES)[number];

export interface CatalogItemFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  name: string;
  category: CatalogCategory;
  unitPrice: number;
  costPrice: number;
  unitLabel: string;
  description: string;
  trackStock: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type CatalogItemDocument = HydratedDocument<CatalogItemFields>;

const catalogItemSchema = new mongoose.Schema<CatalogItemFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    propertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: {
      type: String,
      enum: CATALOG_CATEGORIES,
      required: true,
    },
    unitPrice: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, default: 0, min: 0 },
    unitLabel: { type: String, default: 'pcs', trim: true, maxlength: 32 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    trackStock: { type: Boolean, default: false },
    stockQuantity: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

catalogItemSchema.index(
  { workspaceId: 1, propertyId: 1, name: 1 },
  { unique: true },
);
catalogItemSchema.index({ workspaceId: 1, propertyId: 1, category: 1, isActive: 1 });

export const CatalogItem = mongoose.model<CatalogItemFields>(
  'CatalogItem',
  catalogItemSchema,
);
