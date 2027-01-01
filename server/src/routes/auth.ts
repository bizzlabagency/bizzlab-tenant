import { createHmac } from 'node:crypto';

import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';

import type { AppEnv } from '../config/env.js';
import { PLAN_LIMITS, resolveEffectivePlan } from '../config/plans.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { Session } from '../models/session.js';
import { toPublicUser, User, type UserDocument } from '../models/user.js';
import {
  changePasswordBody,
  forgotPasswordBody,
  loginBody,
  registerBody,
  resendVerificationBody,
  resetPasswordBody,
  updateProfileBody,
  updateThemeBody,
  verifyEmailBody,
  type ChangePasswordBody,
  type ForgotPasswordBody,
  type LoginBody,
  type RegisterBody,
  type ResendVerificationBody,
  type ResetPasswordBody,
  type UpdateProfileBody,
  type UpdateThemeBody,
  type VerifyEmailBody,
} from '../schemas/auth.js';
import {
  consumeAuthToken,
  invalidateUserTokens,
  isWithinTokenCooldown,
  issueAuthToken,
} from '../services/auth-tokens.js';
import {
  buildPasswordChangedMessage,
  buildPasswordResetMessage,
  buildVerifyEmailMessage,
} from '../services/email-templates.js';
import type { Mailer } from '../services/mailer.js';
import { hashPassword, verifyPassword } from '../services/password.js';
import { createSessionService } from '../services/session.js';
import { AppError } from '../utils/app-error.js';
import {
  ACCESS_COOKIE,
  clearAuthCookies,
  REFRESH_COOKIE,
  setAuthCookies,
} from '../utils/auth-cookies.js';

interface AuthRouterOptions {
  env: AppEnv;
  mailer: Mailer;
}

const REGISTER_ACCEPTED_MESSAGE =
  'Permintaan registrasi diterima. Silakan cek email Anda untuk verifikasi akun.';
const RESEND_ACCEPTED_MESSAGE =
  'Jika email terdaftar dan belum diverifikasi, link verifikasi baru telah dikirim.';
const FORGOT_PASSWORD_ACCEPTED_MESSAGE =
  'Jika email terdaftar, link reset password telah dikirim ke inbox Anda.';

export function authRouter({ env, mailer }: AuthRouterOptions) {
  const router = Router();
  const sessions = createSessionService(env);
  const withSuperAdmin = <T extends { email: string }>(u: T) => ({
    ...u,
    isSuperAdmin: env.SUPER_ADMIN_EMAILS.includes(u.email.toLowerCase()),
  });

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const limiter = (
    limit: number,
    options: {
      identifier: string;
      windowMs?: number;
      skipSuccessfulRequests?: boolean;
      keyGenerator?: (req: Request) => string;
      skip?: (req: Request) => boolean;
    },
  ) =>
    rateLimit({
      windowMs: options.windowMs ?? 15 * 60 * 1000,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: () => {
        throw new AppError(429, 'RATE_LIMITED', 'Terlalu banyak request');
      },
      ...options,
    });

  const emailKey = (scope: string, raw: unknown): string => {
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    return createHmac('sha256', env.SESSION_SECRET)
      .update(`rl:${scope}:${normalized}`)
      .digest('hex');
  };

  const hasBodyEmail = (raw: unknown): boolean =>
    typeof raw === 'string' && raw.trim().length > 0;

  const registerLimiter = limiter(env.AUTH_RATE_LIMIT_MAX, {
    identifier: 'register',
  });
  const loginLimiter = limiter(env.AUTH_RATE_LIMIT_MAX, {
    identifier: 'login',
    skipSuccessfulRequests: true,
  });
  const loginAccountLimiter = limiter(env.AUTH_RATE_LIMIT_MAX * 2, {
    identifier: 'login-account',
    skipSuccessfulRequests: true,
    skip: (req) => !hasBodyEmail((req.body as { email?: unknown } | undefined)?.email),
    keyGenerator: (req) =>
      emailKey('login', (req.body as { email?: unknown } | undefined)?.email),
  });
  const refreshLimiter = limiter(env.AUTH_RATE_LIMIT_MAX * 6, {
    identifier: 'refresh',
  });
  const verifyLimiter = limiter(env.AUTH_RATE_LIMIT_MAX * 2, {
    identifier: 'verify-email',
  });
  const forgotLimiter = limiter(env.AUTH_RATE_LIMIT_MAX, {
    identifier: 'forgot-password',
  });

  const sendVerifyLink = async (user: UserDocument): Promise<void> => {
    const { token } = await issueAuthToken({
      secret: env.SESSION_SECRET,
      userId: user._id,
      purpose: 'email_verification',
      ttlMinutes: env.EMAIL_VERIFY_TTL_MINUTES,
      credentialVersion: user.credentialVersion ?? 0,
    });
    const verifyUrl = `${env.APP_PUBLIC_URL}/verify-email#token=${token}`;
    await mailer.send(
      buildVerifyEmailMessage({
        to: user.email,
        name: user.name,
        verifyUrl,
        ttlMinutes: env.EMAIL_VERIFY_TTL_MINUTES,
      }),
    );
  };

  // Registrasi selalu mengembalikan 202 agar status keberadaan email tidak bocor.
  router.post(
    '/register',
    registerLimiter,
    validate({ body: registerBody }),
    async (req, res) => {
      const { name, email, password } = req.validated?.body as RegisterBody;
      const existing = await User.findOne({ email }).select('+credentialVersion');

      if (existing) {
        if (!existing.emailVerifiedAt) {
          const reclaimMs = env.UNVERIFIED_RECLAIM_HOURS * 3_600_000;
          const ageMs = Date.now() - (existing.createdAt?.getTime() ?? Date.now());
          if (reclaimMs > 0 && ageMs >= reclaimMs) {
            existing.name = name;
            existing.passwordHash = await hashPassword(password);
            existing.credentialVersion = (existing.credentialVersion ?? 0) + 1;
            await existing.save();
            await sendVerifyLink(existing);
          } else if (
            !(await isWithinTokenCooldown({
              userId: existing._id,
              purpose: 'email_verification',
              cooldownSeconds: env.RESEND_VERIFICATION_COOLDOWN_SECONDS,
            }))
          ) {
            await sendVerifyLink(existing);
          }
        }
        res.status(202).json({ message: REGISTER_ACCEPTED_MESSAGE });
        return;
      }

      const passwordHash = await hashPassword(password);
      const user = await User.create({
        name,
        email,
        passwordHash,
        emailVerifiedAt: null,
      });

      await sendVerifyLink(user);
      res.status(202).json({ message: REGISTER_ACCEPTED_MESSAGE });
    },
  );

  router.post(
    '/verify-email',
    verifyLimiter,
    validate({ body: verifyEmailBody }),
    async (req, res) => {
      const { token } = req.validated?.body as VerifyEmailBody;

      const consumed = await consumeAuthToken({
        secret: env.SESSION_SECRET,
        purpose: 'email_verification',
        token,
      });

      if (!consumed) {
        throw new AppError(400, 'INVALID_TOKEN', 'Tautan verifikasi tidak valid atau sudah kedaluwarsa');
      }

      const user = await User.findById(consumed.userId).select('+credentialVersion');
      if (!user || (user.credentialVersion ?? 0) !== consumed.credentialVersion) {
        throw new AppError(400, 'INVALID_TOKEN', 'Tautan verifikasi tidak valid');
      }

      if (!user.emailVerifiedAt) {
        user.emailVerifiedAt = new Date();
        await user.save();
      }

      res.json({ message: 'Email berhasil diverifikasi' });
    },
  );

  router.post(
    '/resend-verification',
    verifyLimiter,
    validate({ body: resendVerificationBody }),
    async (req, res) => {
      const { email } = req.validated?.body as ResendVerificationBody;
      const user = await User.findOne({ email }).select('+credentialVersion');

      if (
        user &&
        !user.emailVerifiedAt &&
        !(await isWithinTokenCooldown({
          userId: user._id,
          purpose: 'email_verification',
          cooldownSeconds: env.RESEND_VERIFICATION_COOLDOWN_SECONDS,
        }))
      ) {
        await sendVerifyLink(user);
      }

      res.status(202).json({ message: RESEND_ACCEPTED_MESSAGE });
    },
  );

  router.post(
    '/login',
    loginLimiter,
    loginAccountLimiter,
    validate({ body: loginBody }),
    async (req, res) => {
      const { email, password } = req.validated?.body as LoginBody;
      const user = await User.findOne({ email }).select('+passwordHash');

      const valid = await verifyPassword(user?.passwordHash, password);
      if (!user || !valid) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
      }

      if (!user.emailVerifiedAt) {
        throw new AppError(
          403,
          'EMAIL_NOT_VERIFIED',
          'Silakan verifikasi email Anda sebelum masuk',
        );
      }

      const tokens = await sessions.create(user._id);
      setAuthCookies(res, env, tokens);

      res.json({ user: withSuperAdmin(toPublicUser(user)) });
    },
  );

  router.post('/refresh', refreshLimiter, async (req, res) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE];
    if (!refreshToken || typeof refreshToken !== 'string') {
      clearAuthCookies(res, env);
      throw new AppError(401, 'UNAUTHENTICATED', 'Sesi tidak valid');
    }

    const rotated = await sessions.rotate(refreshToken);

    if (!rotated) {
      clearAuthCookies(res, env);
      throw new AppError(401, 'UNAUTHENTICATED', 'Sesi tidak valid');
    }

    if ('reused' in rotated) {
      clearAuthCookies(res, env);
      req.log.warn(
        { userId: rotated.userId.toString() },
        'Refresh token reuse terdeteksi — sesi dicabut',
      );
      throw new AppError(401, 'TOKEN_REUSE_DETECTED', 'Sesi tidak valid');
    }

    setAuthCookies(res, env, rotated);
    res.json({ status: 'ok' });
  });

  router.post('/logout', async (req, res) => {
    const accessToken = req.cookies?.[ACCESS_COOKIE];
    const refreshToken = req.cookies?.[REFRESH_COOKIE];

    await sessions.revoke({
      accessToken: typeof accessToken === 'string' ? accessToken : undefined,
      refreshToken: typeof refreshToken === 'string' ? refreshToken : undefined,
    });

    clearAuthCookies(res, env);
    res.status(204).end();
  });

  router.post(
    '/forgot-password',
    forgotLimiter,
    validate({ body: forgotPasswordBody }),
    async (req, res) => {
      const { email } = req.validated?.body as ForgotPasswordBody;
      const user = await User.findOne({ email }).select('+credentialVersion');

      if (user && user.emailVerifiedAt) {
        const { token } = await issueAuthToken({
          secret: env.SESSION_SECRET,
          userId: user._id,
          purpose: 'password_reset',
          ttlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
          credentialVersion: user.credentialVersion ?? 0,
        });
        const resetUrl = `${env.APP_PUBLIC_URL}/reset-password#token=${token}`;
        await mailer.send(
          buildPasswordResetMessage({
            to: user.email,
            name: user.name,
            resetUrl,
            ttlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
          }),
        );
      }

      res.status(202).json({ message: FORGOT_PASSWORD_ACCEPTED_MESSAGE });
    },
  );

  router.post(
    '/reset-password',
    forgotLimiter,
    validate({ body: resetPasswordBody }),
    async (req, res) => {
      const { token, password } = req.validated?.body as ResetPasswordBody;
      const newHash = await hashPassword(password);

      let targetUser: { email: string; name: string } | null = null;

      await mongoose.connection.transaction(async (session) => {
        const consumed = await consumeAuthToken({
          secret: env.SESSION_SECRET,
          purpose: 'password_reset',
          token,
          session,
        });

        if (!consumed) {
          throw new AppError(400, 'INVALID_TOKEN', 'Tautan reset password tidak valid atau kedaluwarsa');
        }

        const user = await User.findById(consumed.userId)
          .select('+credentialVersion')
          .session(session);
        if (!user || (user.credentialVersion ?? 0) !== consumed.credentialVersion) {
          throw new AppError(400, 'INVALID_TOKEN', 'Tautan reset password tidak valid');
        }

        user.passwordHash = newHash;
        user.credentialVersion = (user.credentialVersion ?? 0) + 1;
        await user.save({ session });

        await Session.deleteMany({ userId: user._id }, { session });
        await invalidateUserTokens(user._id, undefined, session);
        targetUser = { email: user.email, name: user.name };
      });

      if (targetUser) {
        const info = targetUser as { email: string; name: string };
        await mailer.send(buildPasswordChangedMessage({ to: info.email, name: info.name }));
      }

      clearAuthCookies(res, env);
      res.json({ message: 'Password berhasil diperbarui' });
    },
  );

  // Authenticated account routes
  router.get('/me', authenticate(sessions), (req, res) => {
    res.json({ user: withSuperAdmin(req.user!) });
  });

  router.patch(
    '/profile',
    authenticate(sessions),
    validate({ body: updateProfileBody }),
    async (req, res) => {
      const { name } = req.validated?.body as UpdateProfileBody;
      const user = await User.findByIdAndUpdate(
        req.user!.id,
        { $set: { name } },
        { returnDocument: 'after' },
      );

      if (!user) throw new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');
      res.json({ user: withSuperAdmin(toPublicUser(user)) });
    },
  );

  router.patch(
    '/theme',
    authenticate(sessions),
    validate({ body: updateThemeBody }),
    async (req, res) => {
      const { theme } = req.validated?.body as UpdateThemeBody;
      const user = await User.findById(req.user!.id);
      if (!user) throw new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

      const plan = resolveEffectivePlan(user);
      if (!PLAN_LIMITS[plan].allowedThemes.includes(theme)) {
        throw new AppError(403, 'PLAN_LIMIT_REACHED', 'Tema ini khusus paket Pro');
      }

      user.theme = theme;
      await user.save();
      res.json({ user: withSuperAdmin(toPublicUser(user)) });
    },
  );

  router.post(
    '/change-password',
    authenticate(sessions),
    validate({ body: changePasswordBody }),
    async (req, res) => {
      const { currentPassword, newPassword } = req.validated?.body as ChangePasswordBody;
      const user = await User.findById(req.user!.id).select('+passwordHash +credentialVersion');
      if (!user) throw new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

      const valid = await verifyPassword(user.passwordHash, currentPassword);
      if (!valid) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Password saat ini salah');
      }

      const newHash = await hashPassword(newPassword);

      await mongoose.connection.transaction(async (session) => {
        user.passwordHash = newHash;
        user.credentialVersion = (user.credentialVersion ?? 0) + 1;
        await user.save({ session });
        await Session.deleteMany({ userId: user._id }, { session });
        await invalidateUserTokens(user._id, undefined, session);
      });

      const tokens = await sessions.create(user._id);
      setAuthCookies(res, env, tokens);
      await mailer.send(buildPasswordChangedMessage({ to: user.email, name: user.name }));

      res.json({ message: 'Password berhasil diubah' });
    },
  );

  return router;
}
