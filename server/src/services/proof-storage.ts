import { randomUUID } from 'node:crypto';

import { decodeEncryptionKey, type AppEnv } from '../config/env.js';
import {
  LocalPrivateStorageAdapter,
  type PrivateStorageAdapter,
} from '../storage/storage-adapter.js';
import { AppError } from '../utils/app-error.js';
import {
  decodeAndValidateIdDocument,
  decryptBuffer,
  encryptBuffer,
} from '../utils/pii-crypto.js';

export type ProofEntityKind = 'payment_proof' | 'expense_proof';

function getEncryptionKey(env: Pick<AppEnv, 'PII_ENCRYPTION_KEY'>): Buffer {
  const key = decodeEncryptionKey(env.PII_ENCRYPTION_KEY);
  if (!key) {
    throw new Error('PII_ENCRYPTION_KEY tidak valid');
  }
  return key;
}

function proofAad(
  workspaceId: string,
  kind: ProofEntityKind,
  entityId: string,
): string {
  return `${workspaceId}:${kind}:${entityId}`;
}

function mimeToExt(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'application/pdf') return 'pdf';
  return 'bin';
}

export function createProofStorageService(
  env: Pick<AppEnv, 'PII_ENCRYPTION_KEY' | 'PRIVATE_STORAGE_DIR'>,
  storage: PrivateStorageAdapter = new LocalPrivateStorageAdapter(
    env.PRIVATE_STORAGE_DIR,
  ),
) {
  const key = getEncryptionKey(env);

  async function saveProof(input: {
    workspaceId: string;
    kind: ProofEntityKind;
    entityId: string;
    base64: string;
  }): Promise<{ fileKey: string; mimeType: string }> {
    const validated = decodeAndValidateIdDocument(input.base64);
    const fileKey = `${randomUUID()}.enc`;
    const encrypted = encryptBuffer(
      key,
      validated.buffer,
      proofAad(input.workspaceId, input.kind, input.entityId),
    );
    await storage.put(fileKey, encrypted);
    return { fileKey, mimeType: validated.mimeType };
  }

  async function readProof(input: {
    workspaceId: string;
    kind: ProofEntityKind;
    entityId: string;
    fileKey: string | null | undefined;
    mimeType: string | null | undefined;
    codePrefix: string;
  }): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    if (!input.fileKey || !input.mimeType) {
      throw new AppError(404, 'PROOF_NOT_FOUND', 'Bukti transfer tidak tersedia');
    }
    const encrypted = await storage.get(input.fileKey);
    if (!encrypted) {
      throw new AppError(
        404,
        'PROOF_NOT_FOUND',
        'File bukti transfer tidak ditemukan di penyimpanan',
      );
    }
    const buffer = decryptBuffer(
      key,
      encrypted,
      proofAad(input.workspaceId, input.kind, input.entityId),
    );
    const safePrefix = input.codePrefix.replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `bukti-${safePrefix}.${mimeToExt(input.mimeType)}`;
    return { buffer, mimeType: input.mimeType, filename };
  }

  async function cleanupProof(fileKey: string | null | undefined): Promise<void> {
    if (!fileKey) return;
    await storage.delete(fileKey).catch(() => {});
  }

  return { saveProof, readProof, cleanupProof };
}
