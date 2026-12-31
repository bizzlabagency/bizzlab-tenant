import { createHmac, randomBytes } from 'node:crypto';
import mongoose, { type Types } from 'mongoose';

import type { AppEnv } from '../config/env.js';
import { Session, type SessionFields } from '../models/session.js';
import type { UserDocument } from '../models/user.js';

const MAX_USED_HASHES = 500;

interface IssuedTokens {
  tokens: {
    accessToken: string;
    refreshToken: string;
  };
  fields: Pick<SessionFields, 'accessHash' | 'accessExpiresAt' | 'refreshHash'>;
}

interface CreatedSessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

type RotateResult =
  | {
      accessToken: string;
      refreshToken: string;
      expiresAt: Date;
    }
  | {
      reused: true;
      userId: Types.ObjectId;
    }
  | null;

interface RevokeTokens {
  accessToken?: string;
  refreshToken?: string;
}

export function createSessionService(
  env: Pick<
    AppEnv,
    'SESSION_SECRET' | 'ACCESS_TOKEN_TTL_MINUTES' | 'SESSION_TTL_DAYS'
  >,
) {
  const hash = (token: string): string =>
    createHmac('sha256', env.SESSION_SECRET).update(token).digest('hex');

  const newToken = (): string => randomBytes(32).toString('base64url');
  const after = (ms: number): Date => new Date(Date.now() + ms);
  const now = () => mongoose.trusted({ $gt: new Date() });

  function issueTokens(): IssuedTokens {
    const accessToken = newToken();
    const refreshToken = newToken();

    return {
      tokens: { accessToken, refreshToken },
      fields: {
        accessHash: hash(accessToken),
        accessExpiresAt: after(env.ACCESS_TOKEN_TTL_MINUTES * 60_000),
        refreshHash: hash(refreshToken),
      },
    };
  }

  return {
    async create(userId: Types.ObjectId): Promise<CreatedSessionTokens> {
      const { tokens, fields } = issueTokens();
      const expiresAt = after(env.SESSION_TTL_DAYS * 86_400_000);

      await Session.create({
        userId,
        expiresAt,
        ...fields,
      });

      return { ...tokens, expiresAt };
    },

    findByAccessToken(token: string) {
      return Session.findOne({
        accessHash: hash(token),
        accessExpiresAt: now(),
        expiresAt: now(),
      }).populate<{ userId: UserDocument }>('userId');
    },

    // Rotasi atomik: satu refresh token hanya bisa dipakai satu kali.
    async rotate(refreshToken: string): Promise<RotateResult> {
      const oldHash = hash(refreshToken);
      const { tokens, fields } = issueTokens();

      const session = await Session.findOneAndUpdate(
        {
          refreshHash: oldHash,
          expiresAt: now(),
        },
        {
          $set: fields,
          $push: {
            usedRefreshHashes: {
              $each: [oldHash],
              $slice: -MAX_USED_HASHES,
            },
          },
        },
        { returnDocument: 'after' },
      );

      if (session) {
        return { ...tokens, expiresAt: session.expiresAt };
      }

      // Token lama dipakai ulang: anggap dicuri, hapus seluruh sesinya.
      const reused = await Session.findOneAndDelete({
        usedRefreshHashes: oldHash,
      });

      return reused ? { reused: true, userId: reused.userId } : null;
    },

    async revoke({ accessToken, refreshToken }: RevokeTokens): Promise<void> {
      const filters: Array<Record<string, string>> = [];

      if (accessToken) {
        filters.push({ accessHash: hash(accessToken) });
      }

      if (refreshToken) {
        const refreshHash = hash(refreshToken);
        filters.push({ refreshHash }, { usedRefreshHashes: refreshHash });
      }

      for (const filter of filters) {
        await Session.deleteOne(filter);
      }
    },
  };
}
