import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const RATE_PLAN_SCOPES = ['PROPERTY', 'ROOM_TYPE', 'ROOM'] as const;
export type RatePlanScope = (typeof RATE_PLAN_SCOPES)[number];

export const BILLING_UNITS = ['HOURLY', 'DAILY', 'MONTHLY', 'CUSTOM'] as const;
export type BillingUnit = (typeof BILLING_UNITS)[number];

export const DAILY_RULES = ['ROLLING_24H', 'FIXED_CHECKOUT_TIME'] as const;
export type DailyRule = (typeof DAILY_RULES)[number];

export const MONTHLY_RULES = ['CALENDAR_MONTH', 'FIXED_30_DAYS'] as const;
export type MonthlyRule = (typeof MONTHLY_RULES)[number];

export interface RatePlanFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  scope: RatePlanScope;
  targetId: Types.ObjectId | null;
  name: string;
  description: string;
  billingUnit: BillingUnit;
  durationValue: number;
  basePrice: number;
  dailyRule: DailyRule;
  monthlyRule: MonthlyRule;
  defaultCheckInTime: string | null;
  defaultCheckOutTime: string | null;
  lateFeePerHour: number;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type RatePlanDocument = HydratedDocument<RatePlanFields>;

const ratePlanSchema = new mongoose.Schema<RatePlanFields>(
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
    scope: {
      type: String,
      enum: RATE_PLAN_SCOPES,
      required: true,
      default: 'PROPERTY',
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    billingUnit: {
      type: String,
      enum: BILLING_UNITS,
      required: true,
    },
    durationValue: { type: Number, required: true, min: 1 },
    basePrice: { type: Number, required: true, min: 0 },
    dailyRule: {
      type: String,
      enum: DAILY_RULES,
      default: 'ROLLING_24H',
    },
    monthlyRule: {
      type: String,
      enum: MONTHLY_RULES,
      default: 'CALENDAR_MONTH',
    },
    defaultCheckInTime: { type: String, default: null },
    defaultCheckOutTime: { type: String, default: null },
    lateFeePerHour: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

ratePlanSchema.index({ workspaceId: 1, propertyId: 1, isActive: 1, billingUnit: 1 });
ratePlanSchema.index({ workspaceId: 1, propertyId: 1, scope: 1, targetId: 1 });

export const RatePlan = mongoose.model<RatePlanFields>('RatePlan', ratePlanSchema);
