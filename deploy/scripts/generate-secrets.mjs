#!/usr/bin/env node
/**
 * BizzLab Tenant — Cryptographic Production Secret Generator
 *
 * Penggunaan:
 *   node deploy/scripts/generate-secrets.mjs           # cetak ke stdout
 *   node deploy/scripts/generate-secrets.mjs --write   # buat .env.production baru (tidak menimpa file existing)
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shouldWrite = process.argv.includes('--write');

const sessionSecret = randomBytes(48).toString('base64url');
const piiEncryptionKey = randomBytes(32).toString('hex');

if (!shouldWrite) {
  console.log('# Salin nilai berikut ke .env.production (JANGAN PERNAH DI-COMMIT KE GIT):');
  console.log(`SESSION_SECRET=${sessionSecret}`);
  console.log(`PII_ENCRYPTION_KEY=${piiEncryptionKey}`);
  console.log('\n# PENTING: Backup PII_ENCRYPTION_KEY secara aman di Secret Manager!');
  process.exit(0);
}

const targetPath = path.join(ROOT, '.env.production');
const templatePath = path.join(ROOT, '.env.production.example');

if (existsSync(targetPath)) {
  console.error(
    `[ABORT] File ${targetPath} sudah ada. Demi keamanan, skrip ini tidak menimpa secret yang sudah ada.`,
  );
  process.exit(1);
}

const template = readFileSync(templatePath, 'utf8');
const filled = template
  .replace(
    'SESSION_SECRET=REPLACE_WITH_48_BYTE_BASE64URL_RANDOM_SECRET',
    `SESSION_SECRET=${sessionSecret}`,
  )
  .replace(
    'PII_ENCRYPTION_KEY=REPLACE_WITH_64_CHAR_HEX_32_BYTE_KEY',
    `PII_ENCRYPTION_KEY=${piiEncryptionKey}`,
  );

writeFileSync(targetPath, filled, { encoding: 'utf8', mode: 0o600 });
console.log(`[OK] ${targetPath} berhasil dibuat dengan kunci kriptografi baru.`);
console.log(
  '[NEXT] Edit APP_DOMAIN, APP_PUBLIC_URL, CORS_ORIGINS, dan RESEND_API_KEY di .env.production sebelum deploy.',
);
