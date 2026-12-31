import { createHmac, randomBytes } from 'node:crypto';
import mongoose, { type ClientSession, type Types } from 'mongoose';

import {
  AuthToken,
  type AuthTokenDocument,
  type AuthTokenPurpose,
} from '../models/auth-token.js';

const hashAuthToken = (
  secret: string,
  purpose: AuthTokenPurpose,
  token: string,
): string =>
  createHmac('sha256', secret).update(`${purpose}:${token}`).digest('hex');

export interface IssuedAuthToken {
  token: string;
  expiresAt: Date;
}

export async function issueAuthToken(input: {
  secret: string;
  userId: Types.ObjectId;
  purpose: AuthTokenPurpose;
  ttlMinutes: number;
  credentialVersion?: number;
  session?: ClientSession;
}): Promise<IssuedAuthToken> {
  const {
    secret,
    userId,
    purpose,
    ttlMinutes,
    credentialVersion = 0,
    session,
  } = input;
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

  await AuthToken.deleteMany(
    { userId, purpose, usedAt: null },
    session ? { session } : undefined,
  );

  await AuthToken.create(
    [
      {
        userId,
        purpose,
        tokenHash: hashAuthToken(secret, purpose, token),
        credentialVersion,
        expiresAt,
        usedAt: null,
      },
    ],
    session ? { session } : undefined,
  );

  return { token, expiresAt };
}

export async function consumeAuthToken(input: {
  secret: string;
  purpose: AuthTokenPurpose;
  token: string;
  session?: ClientSession;
}): Promise<AuthTokenDocument | null> {
  const { secret, purpose, token, session } = input;

  return AuthToken.findOneAndUpdate(
    {
      tokenHash: hashAuthToken(secret, purpose, token),
      purpose,
      usedAt: null,
      expiresAt: mongoose.trusted({ $gt: new Date() }),
    },
    { $set: { usedAt: new Date() } },
    {
      returnDocument: 'after',
      ...(session ? { session } : {}),
    },
  );
}

export async function isWithinTokenCooldown(input: {
  userId: Types.ObjectId;
  purpose: AuthTokenPurpose;
  cooldownSeconds: number;
}): Promise<boolean> {
  const { userId, purpose, cooldownSeconds } = input;
  if (cooldownSeconds <= 0) return false;

  const latest = await AuthToken.findOne({ userId, purpose })
    .sort({ createdAt: -1 })
    .select('createdAt')
    .lean<{ createdAt?: Date }>();

  if (!latest?.createdAt) return false;

  return Date.now() - latest.createdAt.getTime() < cooldownSeconds * 1000;
}

export async function hasActiveAuthToken(input: {
  userId: Types.ObjectId;
  purpose: AuthTokenPurpose;
}): Promise<boolean> {
  const { userId, purpose } = input;
  const existing = await AuthToken.exists({
    userId,
    purpose,
    usedAt: null,
    expiresAt: mongoose.trusted({ $gt: new Date() }),
  });

  return Boolean(existing);
}

export async function invalidateUserTokens(
  userId: Types.ObjectId,
  purposes?: AuthTokenPurpose[],
  session?: ClientSession,
): Promise<void> {
  const filter: Record<string, unknown> = {
    userId,
    usedAt: null,
  };

  if (purposes && purposes.length > 0) {
    filter.purpose = mongoose.trusted({ $in: purposes });
  }

  await AuthToken.deleteMany(filter, session ? { session } : undefined);
}
