import mongoose, { type HydratedDocument } from 'mongoose';

import {
  resolveEffectivePlan,
  resolveEffectivePlanExpiresAt,
  resolveEffectiveTheme,
  USER_PLANS,
  USER_THEMES,
  type UserPlan,
  type UserTheme,
} from '../config/plans.js';

export interface UserFields {
  name: string;
  email: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  plan: UserPlan;
  planExpiresAt: Date | null;
  theme?: UserTheme;
  planLockVersion?: number;
  credentialVersion?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: Date | null;
  plan: UserPlan;
  planExpiresAt: Date | null;
  theme: UserTheme;
  createdAt: Date;
}

export type UserDocument = HydratedDocument<UserFields>;

const userSchema = new mongoose.Schema<UserFields>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    plan: {
      type: String,
      enum: USER_PLANS,
      default: 'free',
    },
    planExpiresAt: {
      type: Date,
      default: null,
    },
    theme: {
      type: String,
      enum: USER_THEMES,
      default: 'default',
    },
    planLockVersion: {
      type: Number,
      default: 0,
      select: false,
    },
    credentialVersion: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  { timestamps: true },
);

export const User = mongoose.model<UserFields>('User', userSchema);

export const toPublicUser = (user: UserDocument): PublicUser => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  emailVerifiedAt: user.emailVerifiedAt ?? null,
  plan: resolveEffectivePlan(user),
  planExpiresAt: resolveEffectivePlanExpiresAt(user),
  theme: resolveEffectiveTheme(user),
  createdAt: user.createdAt ?? new Date(),
});
