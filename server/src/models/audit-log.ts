import mongoose, { type Types } from 'mongoose';

export interface AuditChange {
  before: unknown;
  after: unknown;
}

export interface AuditLogFields {
  workspaceId: Types.ObjectId;
  actorId: Types.ObjectId | null;
  action: string;
  entityType: string;
  entityId: Types.ObjectId;
  changes: Record<string, AuditChange>;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new mongoose.Schema<AuditLogFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      immutable: true,
    },
    action: { type: String, required: true, immutable: true },
    entityType: { type: String, required: true, immutable: true },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    changes: { type: mongoose.Schema.Types.Mixed, default: {}, immutable: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {}, immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);

const reject = () => {
  throw new Error('AuditLog bersifat append-only');
};

auditLogSchema.pre(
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
auditLogSchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, reject);
auditLogSchema.pre('save', function () {
  if (!this.isNew) reject();
});

auditLogSchema.index({ workspaceId: 1, createdAt: -1 });
auditLogSchema.index({ workspaceId: 1, entityType: 1, entityId: 1, createdAt: -1 });

export const AuditLog = mongoose.model<AuditLogFields>(
  'AuditLog',
  auditLogSchema,
);
