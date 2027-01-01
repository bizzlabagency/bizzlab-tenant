import mongoose, { type HydratedDocument, type Types } from 'mongoose';

import { BILLING_UNITS, type BillingUnit } from './rate-plan.js';

export const BOOKING_STATUSES = [
  'RESERVED',
  'CHECKED_IN',
  'CHECKED_OUT',
  'CANCELLED',
  'NO_SHOW',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const RENTAL_PAYMENT_STATUSES = [
  'UNPAID',
  'PARTIAL',
  'PAID',
  'OVERPAID',
] as const;
export type RentalPaymentStatus = (typeof RENTAL_PAYMENT_STATUSES)[number];

export interface RentalSegment {
  segmentId: string;
  segmentType: 'INITIAL' | 'EXTENSION';
  startAt: Date;
  endAt: Date;
  ratePlanId: Types.ObjectId | null;
  ratePlanNameSnapshot: string;
  billingUnitSnapshot: BillingUnit;
  durationValueSnapshot: number;
  unitCount: number;
  unitPriceSnapshot: number;
  subtotal: number;
  discountAmount: number;
  netAmount: number;
  manualOverrideReason: string;
  ledgerEntryId: Types.ObjectId;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

export interface RentalBillingSummary {
  rentalSubtotal: number;
  additionalFeesTotal: number;
  discountTotal: number;
  totalBilled: number;
  totalPaid: number;
  paymentStatus: RentalPaymentStatus;
}

export interface RentalTransactionFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  roomId: Types.ObjectId;
  tenantId: Types.ObjectId;
  transactionCode: string;
  bookingDate: Date;
  checkInAt: Date;
  checkOutAt: Date;
  actualCheckInAt: Date | null;
  actualCheckOutAt: Date | null;
  bookingStatus: BookingStatus;
  autoRenew: boolean;
  segments: RentalSegment[];
  billingSummary: RentalBillingSummary;
  notes: string;
  cancelReason: string;
  version: number;
  createdBy: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export type RentalTransactionDocument =
  HydratedDocument<RentalTransactionFields>;

const segmentSchema = new mongoose.Schema<RentalSegment>(
  {
    segmentId: { type: String, required: true },
    segmentType: {
      type: String,
      enum: ['INITIAL', 'EXTENSION'],
      required: true,
    },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    ratePlanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RatePlan',
      default: null,
    },
    ratePlanNameSnapshot: { type: String, required: true },
    billingUnitSnapshot: {
      type: String,
      enum: BILLING_UNITS,
      required: true,
    },
    durationValueSnapshot: { type: Number, required: true, min: 1 },
    unitCount: { type: Number, required: true, min: 1 },
    unitPriceSnapshot: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, required: true, min: 0 },
    manualOverrideReason: { type: String, default: '' },
    ledgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const billingSummarySchema = new mongoose.Schema<RentalBillingSummary>(
  {
    rentalSubtotal: { type: Number, default: 0 },
    additionalFeesTotal: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },
    totalBilled: { type: Number, default: 0 },
    totalPaid: { type: Number, default: 0 },
    paymentStatus: {
      type: String,
      enum: RENTAL_PAYMENT_STATUSES,
      default: 'UNPAID',
    },
  },
  { _id: false },
);

const rentalTransactionSchema = new mongoose.Schema<RentalTransactionFields>(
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
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      required: true,
    },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    transactionCode: { type: String, required: true, trim: true },
    bookingDate: { type: Date, required: true },
    checkInAt: { type: Date, required: true },
    checkOutAt: { type: Date, required: true },
    actualCheckInAt: { type: Date, default: null },
    actualCheckOutAt: { type: Date, default: null },
    bookingStatus: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'RESERVED',
    },
    autoRenew: { type: Boolean, default: false },
    segments: { type: [segmentSchema], default: [] },
    billingSummary: { type: billingSummarySchema, default: () => ({}) },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    cancelReason: { type: String, default: '', trim: true, maxlength: 500 },
    version: { type: Number, default: 1 },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true },
);

// Compound index utama untuk cek anti-overlap timestamp & Calendar Timeline
rentalTransactionSchema.index({
  workspaceId: 1,
  roomId: 1,
  bookingStatus: 1,
  checkInAt: 1,
  checkOutAt: 1,
});
rentalTransactionSchema.index(
  { workspaceId: 1, transactionCode: 1 },
  { unique: true },
);
rentalTransactionSchema.index({
  workspaceId: 1,
  propertyId: 1,
  bookingStatus: 1,
  checkInAt: -1,
});
rentalTransactionSchema.index({
  workspaceId: 1,
  tenantId: 1,
  checkInAt: -1,
});

export const RentalTransaction = mongoose.model<RentalTransactionFields>(
  'RentalTransaction',
  rentalTransactionSchema,
);
