import type { Response } from 'express';

import type { AppEnv } from '../config/env.js';

// Nama cookie terpisah dari BizzLab CRM (bl_*) agar tidak bentrok.
export const ACCESS_COOKIE = 'blt_access';
export const REFRESH_COOKIE = 'blt_refresh';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

type CookieEnv = Pick<
  AppEnv,
  'NODE_ENV' | 'APP_PUBLIC_URL' | 'ACCESS_TOKEN_TTL_MINUTES'
>;

const baseOptions = (env: CookieEnv, path: string) => ({
  httpOnly: true,
  secure:
    env.NODE_ENV === 'production' ||
    env.APP_PUBLIC_URL.startsWith('https://'),
  sameSite: 'lax' as const,
  path,
});

const accessOptions = (env: CookieEnv) => baseOptions(env, '/api');
const refreshOptions = (env: CookieEnv) => baseOptions(env, '/api/v1/auth');

export function setAuthCookies(
  res: Response,
  env: CookieEnv,
  { accessToken, refreshToken, expiresAt }: AuthTokens,
): void {
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...accessOptions(env),
    maxAge: env.ACCESS_TOKEN_TTL_MINUTES * 60_000,
  });

  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...refreshOptions(env),
    expires: expiresAt,
  });
}

export function clearAuthCookies(res: Response, env: CookieEnv): void {
  res.clearCookie(ACCESS_COOKIE, accessOptions(env));
  res.clearCookie(REFRESH_COOKIE, refreshOptions(env));
}
