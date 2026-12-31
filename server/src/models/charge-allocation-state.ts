import mongoose, { type HydratedDocument, type Types } from 'mongoose';

import { LEDGER_CATEGORIES, type LedgerCategory } from './ledger-entry.js';

export const CHARGE_ALLOCATION_STATUSES = [
  'UNPAID',
  'PARTIAL',
  'PAID',
  'VOIDED',
] as const;
export type ChargeAllocationStatus =
  (typeof CHARGE_ALLOCATION_STATUSES)[number];

/**
 * Tabel state pendamping per charge debit agar LedgerEntry tetap 100% immutable
 * sambil memungkinkan query Auto-FIFO ultra-cepat dan sinkronisasi status sewa.
 */
export interface ChargeAllocationStateFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  tenantId: Types.ObjectId;
  ledgerEntryId: Types.ObjectId;
  rentalTransactionId: Types.ObjectId | null;
  sequenceNo: number;
  chargeDate: Date;
  category: LedgerCategory;
  description: string;
  originalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: ChargeAllocationStatus;
  createdAt?: Date;
  updatedAt?: Date;
}

export type ChargeAllocationStateDocument =
  HydratedDocument<ChargeAllocationStateFields>;

const chargeAllocationStateSchema =
  new mongoose.Schema<ChargeAllocationStateFields>(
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
      tenantId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tenant',
        required: true,
      },
      ledgerEntryId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'LedgerEntry',
        required: true,
        unique: true,
      },
      rentalTransactionId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null,
      },
      sequenceNo: { type: Number, required: true, min: 1 },
      chargeDate: { type: Date, required: true },
      category: { type: String, enum: LEDGER_CATEGORIES, required: true },
      description: { type: String, required: true },
      originalAmount: { type: Number, required: true, min: 1 },
      paidAmount: { type: Number, default: 0, min: 0 },
      remainingAmount: { type: Number, required: true, min: 0 },
      status: {
        type: String,
        enum: CHARGE_ALLOCATION_STATUSES,
        default: 'UNPAID',
      },
    },
    { timestamps: true },
  );

chargeAllocationStateSchema.index({
  workspaceId: 1,
  tenantId: 1,
  status: 1,
  chargeDate: 1,
  sequenceNo: 1,
});
chargeAllocationStateSchema.index({ workspaceId: 1, rentalTransactionId: 1 });

export const ChargeAllocationState =
  mongoose.model<ChargeAllocationStateFields>(
    'ChargeAllocationState',
    chargeAllocationStateSchema,
  );
