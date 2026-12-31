import mongoose, { type Types } from 'mongoose';

export interface IdempotencyRecordFields {
  workspaceId: Types.ObjectId;
  key: string;
  requestHash: string;
  status: 'processing' | 'completed';
  responseStatus?: number;
  responseBody?: unknown;
  expiresAt: Date;
}

const idempotencyRecordSchema = new mongoose.Schema<IdempotencyRecordFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    key: {
      type: String,
      required: true,
      maxlength: 128,
    },
    requestHash: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['processing', 'completed'],
      required: true,
    },
    responseStatus: {
      type: Number,
    },
    responseBody: {
      type: mongoose.Schema.Types.Mixed,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
);

idempotencyRecordSchema.index({ workspaceId: 1, key: 1 }, { unique: true });
idempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const IdempotencyRecord = mongoose.model<IdempotencyRecordFields>(
  'IdempotencyRecord',
  idempotencyRecordSchema,
);
