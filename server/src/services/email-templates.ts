import type { EmailMessage } from './mailer.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildVerifyEmailMessage(input: {
  to: string;
  name: string;
  verifyUrl: string;
  ttlMinutes: number;
}): EmailMessage {
  const safeName = escapeHtml(input.name);
  const safeUrl = escapeHtml(input.verifyUrl);

  return {
    to: input.to,
    subject: 'Verifikasi Email Akun BizzLab Tenant',
    text: `Halo ${input.name},\n\nSilakan verifikasi email Anda melalui tautan berikut (berlaku ${input.ttlMinutes} menit):\n${input.verifyUrl}\n\nJika Anda tidak merasa mendaftar, abaikan email ini.`,
    html: `<p>Halo ${safeName},</p><p>Silakan verifikasi email Anda untuk mulai menggunakan <strong>BizzLab Tenant</strong>:</p><p><a href="${safeUrl}">Verifikasi Email</a></p><p>Tautan berlaku selama ${input.ttlMinutes} menit.</p>`,
  };
}

export function buildPasswordResetMessage(input: {
  to: string;
  name: string;
  resetUrl: string;
  ttlMinutes: number;
}): EmailMessage {
  const safeName = escapeHtml(input.name);
  const safeUrl = escapeHtml(input.resetUrl);

  return {
    to: input.to,
    subject: 'Reset Password BizzLab Tenant',
    text: `Halo ${input.name},\n\nGunakan tautan berikut untuk mengatur ulang password Anda (berlaku ${input.ttlMinutes} menit):\n${input.resetUrl}\n\nJika Anda tidak meminta reset password, abaikan email ini.`,
    html: `<p>Halo ${safeName},</p><p>Klik tautan berikut untuk mengatur ulang password Anda:</p><p><a href="${safeUrl}">Reset Password</a></p><p>Tautan berlaku selama ${input.ttlMinutes} menit.</p>`,
  };
}

export function buildPasswordChangedMessage(input: {
  to: string;
  name: string;
}): EmailMessage {
  const safeName = escapeHtml(input.name);

  return {
    to: input.to,
    subject: 'Password Akun BizzLab Tenant Diubah',
    text: `Halo ${input.name},\n\nPassword akun BizzLab Tenant Anda baru saja diubah. Semua sesi aktif lainnya telah dikeluarkan demi keamanan.`,
    html: `<p>Halo ${safeName},</p><p>Password akun <strong>BizzLab Tenant</strong> Anda baru saja diubah. Semua sesi aktif lainnya telah dikeluarkan demi keamanan.</p>`,
  };
}

export function buildWorkspaceInviteMessage(input: {
  to: string;
  workspaceName: string;
  inviterName: string;
  role: string;
  inviteUrl: string;
  expiresDays: number;
}): EmailMessage {
  const safeWs = escapeHtml(input.workspaceName);
  const safeInviter = escapeHtml(input.inviterName);
  const safeRole = escapeHtml(input.role);
  const safeUrl = escapeHtml(input.inviteUrl);

  return {
    to: input.to,
    subject: `Undangan bergabung ke ${input.workspaceName} di BizzLab Tenant`,
    text: `${input.inviterName} mengundang Anda bergabung ke workspace "${input.workspaceName}" sebagai ${input.role}.\n\nTerima undangan (berlaku ${input.expiresDays} hari):\n${input.inviteUrl}`,
    html: `<p><strong>${safeInviter}</strong> mengundang Anda bergabung ke workspace <strong>${safeWs}</strong> sebagai <strong>${safeRole}</strong>.</p><p><a href="${safeUrl}">Terima Undangan</a></p><p>Tautan berlaku selama ${input.expiresDays} hari.</p>`,
  };
}
