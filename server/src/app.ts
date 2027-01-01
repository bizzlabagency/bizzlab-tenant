import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';

import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';

import type { AppEnv } from './config/env.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { adminPlansRouter } from './routes/admin-plans.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { invitationRouter } from './routes/invitations.js';
import { publicRegistrationRouter } from './routes/public-registration.js';
import { workspaceRouter } from './routes/workspaces.js';
import { createMailer, type Mailer } from './services/mailer.js';
import { AppError } from './utils/app-error.js';

interface CreateAppOptions {
  env: AppEnv;
  logger: Logger;
  isReady: () => Promise<boolean>;
  mailer?: Mailer;
}

function buildHelmetOptions(env: AppEnv): Parameters<typeof helmet>[0] {
  const isHttpsPublic =
    env.NODE_ENV === 'production' && env.APP_PUBLIC_URL.startsWith('https://');

  return {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        upgradeInsecureRequests: isHttpsPublic ? [] : null,
      },
    },
    referrerPolicy: { policy: 'no-referrer' },
  };
}

export function createApp({
  env,
  logger,
  isReady,
  mailer = createMailer(env, logger),
}: CreateAppOptions): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      // Query string tidak dicatat agar token atau data pribadi tidak masuk log.
      serializers: {
        req: (req) => ({
          id: req.id,
          method: req.method,
          url: req.url.split('?')[0],
        }),
      },
    }),
  );

  app.use(helmet(buildHelmetOptions(env)));
  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    next();
  });

  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
    }),
  );

  app.use('/health', healthRouter({ isReady }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: env.RATE_LIMIT_MAX,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: () => {
        throw new AppError(429, 'RATE_LIMITED', 'Terlalu banyak request');
      },
    }),
  );

  const defaultJson = express.json({ limit: '100kb' });
  app.use((req, res, next) => {
    // Endpoint upload dokumen KTP, bukti transfer, dan import Excel memiliki parser limit + magic-byte validator sendiri.
    if (
      req.path === '/api/v1/public/tenant-registration/submit' ||
      /^\/api\/v1\/workspaces\/[a-f0-9]{24}\/tenants\/[a-f0-9]{24}\/private-profile$/i.test(
        req.path,
      ) ||
      /^\/api\/v1\/workspaces\/[a-f0-9]{24}\/tenants\/[a-f0-9]{24}\/payments$/i.test(
        req.path,
      ) ||
      /^\/api\/v1\/workspaces\/[a-f0-9]{24}\/expenses$/i.test(req.path) ||
      /^\/api\/v1\/workspaces\/[a-f0-9]{24}\/imports\/excel\/(preview|commit)$/i.test(
        req.path,
      )
    ) {
      return next();
    }
    return defaultJson(req, res, next);
  });
  app.use('/api', csrfProtection(env));
  app.use(cookieParser());

  app.use('/api/v1/auth', authRouter({ env, mailer }));
  app.use('/api/v1/admin', adminPlansRouter({ env }));
  app.use('/api/v1/public/tenant-registration', publicRegistrationRouter({ env }));
  app.use('/api/v1/workspaces', workspaceRouter({ env, mailer }));
  app.use('/api/v1/invitations', invitationRouter({ env }));

  if (env.SERVE_WEB) {
    const webDir = env.WEB_DIST_DIR;
    const indexHtmlPath = path.join(webDir, 'index.html');
    const assetsDir = path.join(webDir, 'assets') + path.sep;
    const brandDir = path.join(webDir, 'brand') + path.sep;

    if (!existsSync(indexHtmlPath)) {
      throw new Error(
        `SERVE_WEB=true namun file frontend tidak ditemukan di ${indexHtmlPath}. Jalankan build web terlebih dahulu.`,
      );
    }

    app.use(
      express.static(webDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.startsWith(assetsDir)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return;
          }
          if (
            filePath.startsWith(brandDir) ||
            path.basename(filePath) === 'favicon.svg'
          ) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return;
          }
          res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return next();
      }
      if (
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        req.path === '/health' ||
        req.path.startsWith('/health/') ||
        req.path.startsWith('/assets/')
      ) {
        return next();
      }

      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
