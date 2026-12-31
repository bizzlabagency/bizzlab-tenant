import { z } from 'zod';

import { USER_THEMES } from '../config/plans.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

const newPassword = z
  .string()
  .min(12, 'Password minimal 12 karakter')
  .max(128);

const authToken = z
  .string()
  .trim()
  .min(16, 'Token tidak valid')
  .max(256, 'Token tidak valid');

export const registerBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email,
  password: newPassword,
});

export const loginBody = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});

export const verifyEmailBody = z.strictObject({
  token: authToken,
});

export const resendVerificationBody = z.strictObject({
  email,
});

export const forgotPasswordBody = z.strictObject({
  email,
});

export const resetPasswordBody = z.strictObject({
  token: authToken,
  password: newPassword,
});

export const updateProfileBody = z.strictObject({
  name: z.string().trim().min(1, 'Nama wajib diisi').max(100),
});

export const changePasswordBody = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword,
});

export const updateThemeBody = z.strictObject({
  theme: z.enum(USER_THEMES),
});

export type RegisterBody = z.infer<typeof registerBody>;
export type LoginBody = z.infer<typeof loginBody>;
export type VerifyEmailBody = z.infer<typeof verifyEmailBody>;
export type ResendVerificationBody = z.infer<typeof resendVerificationBody>;
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBody>;
export type ResetPasswordBody = z.infer<typeof resetPasswordBody>;
export type UpdateProfileBody = z.infer<typeof updateProfileBody>;
export type ChangePasswordBody = z.infer<typeof changePasswordBody>;
export type UpdateThemeBody = z.infer<typeof updateThemeBody>;
