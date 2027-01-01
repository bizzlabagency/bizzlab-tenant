import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from '@/lib/api/client';
import type { UserTheme } from '@/lib/theme';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: string | null;
  plan: 'free' | 'pro';
  planExpiresAt: string | null;
  theme: UserTheme;
  isSuperAdmin?: boolean;
  createdAt: string;
}

export const currentUserQuery = queryOptions({
  queryKey: ['auth', 'me'],
  queryFn: async () => {
    const res = await apiRequest<{ user: PublicUser }>('/auth/me');
    return res.user;
  },
  retry: false,
  staleTime: 60_000,
});

export function loginApi(body: { email: string; password: string }) {
  return apiRequest<{ user: PublicUser }>('/auth/login', {
    method: 'POST',
    body,
    skipAuthRefresh: true,
  });
}

export function registerApi(body: {
  name: string;
  email: string;
  password: string;
}) {
  return apiRequest<{ message: string }>('/auth/register', {
    method: 'POST',
    body,
    skipAuthRefresh: true,
  });
}

export function verifyEmailApi(token: string) {
  return apiRequest<{ message: string }>('/auth/verify-email', {
    method: 'POST',
    body: { token },
    skipAuthRefresh: true,
  });
}

export function forgotPasswordApi(email: string) {
  return apiRequest<{ message: string }>('/auth/forgot-password', {
    method: 'POST',
    body: { email },
    skipAuthRefresh: true,
  });
}

export function resetPasswordApi(body: { token: string; password: string }) {
  return apiRequest<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body,
    skipAuthRefresh: true,
  });
}

export function logoutApi() {
  return apiRequest<void>('/auth/logout', {
    method: 'POST',
    skipAuthRefresh: true,
  });
}

export function updateProfileApi(name: string) {
  return apiRequest<{ user: PublicUser }>('/auth/profile', {
    method: 'PATCH',
    body: { name },
  });
}

export function updateThemeApi(theme: UserTheme) {
  return apiRequest<{ user: PublicUser }>('/auth/theme', {
    method: 'PATCH',
    body: { theme },
  });
}

export function changePasswordApi(body: {
  currentPassword: string;
  newPassword: string;
}) {
  return apiRequest<{ message: string }>('/auth/change-password', {
    method: 'POST',
    body,
  });
}

// Cache sementara di memori agar React 19 StrictMode (yang memanggil initializer useState 2x di dev)
// tidak kehilangan #token= pada pemanggilan kedua setelah hash dibersihkan dari URL bar.
let cachedHashToken: { path: string; token: string } | null = null;

export function readAndClearHashToken(): string {
  const path = window.location.pathname;
  const hash = window.location.hash;
  const match = hash.match(/token=([^&]+)/);
  if (match?.[1]) {
    const token = decodeURIComponent(match[1]);
    cachedHashToken = { path, token };
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search,
    );
    return token;
  }
  if (cachedHashToken && cachedHashToken.path === path) {
    return cachedHashToken.token;
  }
  return '';
}
