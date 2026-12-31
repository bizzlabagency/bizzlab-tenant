import type { RequestHandler } from 'express';

import type { AppEnv } from '../config/env.js';
import { AppError } from '../utils/app-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Proteksi CSRF berlapis:
 * 1. Header custom X-CSRF-Protection: 1 wajib ada pada method mutasi.
 * 2. Jika header Origin ada, harus cocok dengan whitelist CORS_ORIGINS.
 * 3. Dipadukan dengan cookie HttpOnly + SameSite=Lax.
 */
export const csrfProtection = (
  env: Pick<AppEnv, 'CORS_ORIGINS'>,
): RequestHandler => {
  const allowed = new Set(
    env.CORS_ORIGINS.map((origin) => new URL(origin).origin),
  );

  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    const origin = req.get('origin');

    if (
      req.get('x-csrf-protection') !== '1' ||
      (origin && !allowed.has(origin))
    ) {
      throw new AppError(403, 'CSRF_REJECTED', 'Request ditolak');
    }

    next();
  };
};
