import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import type { AppEnv } from '../config/env.js';
import { validate } from '../middleware/validate.js';
import {
  privateProfileBody,
  type PrivateProfileBody,
} from '../schemas/pii.js';
import { createPiiVaultService } from '../services/pii-vault.js';
import { AppError } from '../utils/app-error.js';

const TOKEN_HEADER = 'x-registration-token';

function readHeaderToken(req: express.Request): string {
  const raw = req.get(TOKEN_HEADER)?.trim();
  if (!raw || raw.length < 20 || raw.length > 128) {
    throw new AppError(
      410,
      'REGISTRATION_TOKEN_INVALID',
      'Tautan pendaftaran data pribadi tidak valid',
    );
  }
  return raw;
}

/**
 * Endpoint publik "Daftar Pribadi" (Zero Login, Write-Only, Single-Use Token via Header).
 * Token dikirim dari #token= fragment browser melalui header X-Registration-Token
 * sehingga tidak pernah muncul di URL server atau access log.
 */
export function publicRegistrationRouter({ env }: { env: AppEnv }) {
  const router = Router();
  const piiVault = createPiiVaultService(env);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  const publicLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.PUBLIC_REG_RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Terlalu banyak percobaan. Silakan coba lagi beberapa saat lagi.',
      );
    },
  });

  router.use(publicLimiter);

  router.get('/verify', async (req, res) => {
    const token = readHeaderToken(req);
    const info = await piiVault.verifyPublicRegistrationToken(token);
    res.json(info);
  });

  router.post(
    '/submit',
    express.json({ limit: '8mb' }),
    validate({ body: privateProfileBody }),
    async (req, res) => {
      const token = readHeaderToken(req);
      const result = await piiVault.submitPublicRegistration(
        token,
        req.validated?.body as PrivateProfileBody,
      );
      res.status(201).json(result);
    },
  );

  return router;
}
