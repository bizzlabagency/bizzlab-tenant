import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export interface SessionFields {
  userId: Types.ObjectId;
  accessHash: string;
  accessExpiresAt: Date;
  refreshHash: string;
  usedRefreshHashes: string[];
  expiresAt: Date;
}

export type SessionDocument = HydratedDocument<SessionFields> & {
  createdAt: Date;
  updatedAt: Date;
};

const sessionSchema = new mongoose.Schema<SessionFields>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    accessHash: {
      type: String,
      required: true,
      unique: true,
    },
    accessExpiresAt: {
      type: Date,
      required: true,
    },
    refreshHash: {
      type: String,
      required: true,
      unique: true,
    },
    usedRefreshHashes: {
      type: [String],
      default: [],
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      expires: 0,
    },
  },
  { timestamps: true },
);

export const Session = mongoose.model<SessionFields>('Session', sessionSchema);
