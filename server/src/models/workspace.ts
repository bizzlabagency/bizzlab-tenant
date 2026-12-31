import mongoose, { type Types } from 'mongoose';

export interface WorkspaceFields {
  name: string;
  slug: string;
  createdBy: Types.ObjectId;
  ownerId?: Types.ObjectId;
  memberRevision?: number;
}

const workspaceSchema = new mongoose.Schema<WorkspaceFields>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, unique: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    memberRevision: { type: Number, default: 0 },
  },
  { timestamps: true },
);

workspaceSchema.index({ ownerId: 1 });
workspaceSchema.index({ createdBy: 1 });

export const Workspace = mongoose.model<WorkspaceFields>(
  'Workspace',
  workspaceSchema,
);

export const getWorkspaceOwnerId = (
  workspace: Pick<WorkspaceFields, 'ownerId' | 'createdBy'>,
): Types.ObjectId => workspace.ownerId ?? workspace.createdBy;
