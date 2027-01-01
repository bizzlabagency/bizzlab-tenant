import mongoose, { type Types } from 'mongoose';

export type CounterScope = 'TRX' | 'PAY' | 'DEP' | 'EXP';

export interface CounterFields {
  workspaceId: Types.ObjectId;
  scope: CounterScope;
  dateKey: string;
  seq: number;
}

const counterSchema = new mongoose.Schema<CounterFields>({
  workspaceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workspace',
    required: true,
  },
  scope: {
    type: String,
    enum: ['TRX', 'PAY', 'DEP', 'EXP'],
    required: true,
  },
  dateKey: {
    type: String,
    required: true,
    maxlength: 16,
  },
  seq: {
    type: Number,
    default: 0,
  },
});

counterSchema.index({ workspaceId: 1, scope: 1, dateKey: 1 }, { unique: true });

export const Counter = mongoose.model<CounterFields>('Counter', counterSchema);
