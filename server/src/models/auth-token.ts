import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const AUTH_TOKEN_PURPOSES = [
  'email_verification',
  'password_reset',
] as const;

export type AuthTokenPurpose = (typeof AUTH_TOKEN_PURPOSES)[number];

export interface AuthTokenFields {
  userId: Types.ObjectId;
  purpose: AuthTokenPurpose;
  tokenHash: string;
  credentialVersion: number;
  expiresAt: Date;
  usedAt: Date | null;
}

export type AuthTokenDocument = HydratedDocument<AuthTokenFields> & {
  createdAt: Date;
  updatedAt: Date;
};

const authTokenSchema = new mongoose.Schema<AuthTokenFields>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    purpose: {
      type: String,
      enum: AUTH_TOKEN_PURPOSES,
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    credentialVersion: {
      type: Number,
      default: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

authTokenSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthToken = mongoose.model<AuthTokenFields>(
  'AuthToken',
  authTokenSchema,
);
