import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { AppError } from './app-error.js';

const ALGO = 'aes-256-gcm';
const IV_LEN = 12;
const TAG_LEN = 16;
const VERSION_BYTE = 1;
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB

export function encryptField(
  key: Buffer,
  plaintext: string,
  aad: string,
): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptField(
  key: Buffer,
  payload: string,
  aad: string,
): string {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Format ciphertext PII tidak valid');
  }
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');

  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
}

export function encryptBuffer(
  key: Buffer,
  plaintext: Buffer,
  aad: string,
): Buffer {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([VERSION_BYTE]), iv, tag, encrypted]);
}

export function decryptBuffer(
  key: Buffer,
  envelope: Buffer,
  aad: string,
): Buffer {
  if (envelope.length < 1 + IV_LEN + TAG_LEN + 1 || envelope[0] !== VERSION_BYTE) {
    throw new Error('Format envelope file terenkripsi tidak valid');
  }
  const iv = envelope.subarray(1, 1 + IV_LEN);
  const tag = envelope.subarray(1 + IV_LEN, 1 + IV_LEN + TAG_LEN);
  const ciphertext = envelope.subarray(1 + IV_LEN + TAG_LEN);

  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function maskIdNumber(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(cleaned.length - 4, 12))}${cleaned.slice(-4)}`;
}

export type AllowedIdDocumentMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'application/pdf';

/**
 * Validasi file KTP berdasarkan magic bytes biner asli (bukan ekstensi atau Content-Type).
 */
export function decodeAndValidateIdDocument(base64Input: string): {
  buffer: Buffer;
  mimeType: AllowedIdDocumentMime;
  ext: string;
} {
  // Bersihkan prefix data URL bila dikirim oleh browser FileReader
  const cleaned = base64Input.replace(/^data:[^;]+;base64,/, '').trim();
  const buffer = Buffer.from(cleaned, 'base64');

  if (buffer.length === 0) {
    throw new AppError(400, 'INVALID_FILE', 'File dokumen tidak boleh kosong');
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw new AppError(
      413,
      'FILE_TOO_LARGE',
      'Ukuran file dokumen maksimal 5 MB',
    );
  }

  // JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { buffer, mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { buffer, mimeType: 'image/png', ext: 'png' };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { buffer, mimeType: 'image/webp', ext: 'webp' };
  }

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return { buffer, mimeType: 'application/pdf', ext: 'pdf' };
  }

  throw new AppError(
    400,
    'INVALID_FILE_TYPE',
    'Format file tidak didukung. Hanya JPEG, PNG, WEBP, atau PDF yang diizinkan.',
  );
}
