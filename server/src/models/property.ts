import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export interface PropertySettings {
  defaultCheckInTime: string;
  defaultCheckOutTime: string;
  lateCheckoutGraceMinutes: number;
  defaultTurnoverBufferMinutes: number;
  allowStaffCheckOutWithDebt: boolean;
}

export interface PropertyFields {
  workspaceId: Types.ObjectId;
  name: string;
  code: string;
  address: string;
  phone: string;
  timezone: string;
  currency: string;
  settings: PropertySettings;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type PropertyDocument = HydratedDocument<PropertyFields>;

const settingsSchema = new mongoose.Schema<PropertySettings>(
  {
    defaultCheckInTime: { type: String, default: '14:00' },
    defaultCheckOutTime: { type: String, default: '12:00' },
    lateCheckoutGraceMinutes: { type: Number, default: 30, min: 0, max: 720 },
    defaultTurnoverBufferMinutes: { type: Number, default: 0, min: 0, max: 720 },
    allowStaffCheckOutWithDebt: { type: Boolean, default: true },
  },
  { _id: false },
);

const propertySchema = new mongoose.Schema<PropertyFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 16,
    },
    address: { type: String, default: '', trim: true, maxlength: 500 },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    timezone: { type: String, default: 'Asia/Jakarta', trim: true, maxlength: 64 },
    currency: { type: String, default: 'IDR', trim: true, uppercase: true, maxlength: 8 },
    settings: { type: settingsSchema, default: () => ({}) },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

propertySchema.index({ workspaceId: 1, code: 1 }, { unique: true });
propertySchema.index({ workspaceId: 1, isActive: 1, name: 1 });

export const Property = mongoose.model<PropertyFields>('Property', propertySchema);
