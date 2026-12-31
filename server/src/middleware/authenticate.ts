import type { RequestHandler } from 'express';

import {
  toPublicUser,
  type PublicUser,
  type UserDocument,
} from '../models/user.js';
import { AppError } from '../utils/app-error.js';
import { ACCESS_COOKIE } from '../utils/auth-cookies.js';

interface AuthenticatedSession {
  userId: UserDocument;
}

interface AuthSessionService {
  findByAccessToken(token: string): unknown;
}

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser;
      session?: AuthenticatedSession;
    }
  }
}

export function authenticate(sessions: AuthSessionService): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[ACCESS_COOKIE];

      if (!token || typeof token !== 'string') {
        throw new AppError(401, 'UNAUTHENTICATED', 'Sesi tidak valid');
      }

      const result = await sessions.findByAccessToken(token);
      const session = result as AuthenticatedSession | null;

      if (!session || !session.userId) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Sesi tidak valid');
      }

      req.user = toPublicUser(session.userId);
      req.session = session;

      next();
    } catch (error) {
      next(error);
    }
  };
}
