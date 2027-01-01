import { createHash } from 'node:crypto';

import type { RequestHandler } from 'express';

import { IdempotencyRecord } from '../models/idempotency-record.js';
import { AppError } from '../utils/app-error.js';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

function fingerprintRequest(method: string, path: string, body: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify({ method, path, body: body ?? null }))
    .digest('hex');
}

/**
 * Middleware Idempotency-Key untuk endpoint finansial/mutasi penting.
 * Mencegah dobel pencatatan akibat double-click kasir atau network retry.
 */
export function idempotency(options: { required?: boolean } = {}): RequestHandler {
  const { required = false } = options;

  return async (req, res, next) => {
    const rawKey = req.get('idempotency-key')?.trim();

    if (!rawKey) {
      if (required) {
        throw new AppError(
          400,
          'IDEMPOTENCY_KEY_REQUIRED',
          'Header Idempotency-Key wajib disertakan',
        );
      }
      return next();
    }

    if (!KEY_PATTERN.test(rawKey)) {
      throw new AppError(
        400,
        'INVALID_IDEMPOTENCY_KEY',
        'Format header Idempotency-Key tidak valid (8-128 karakter alfanumerik/._:-)',
      );
    }

    const workspaceId = req.workspace?.id;
    if (!workspaceId) {
      return next();
    }

    const requestHash = fingerprintRequest(req.method, req.originalUrl.split('?')[0], req.body);

    const existing = await IdempotencyRecord.findOne({
      workspaceId,
      key: rawKey,
    }).lean();

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new AppError(
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency-Key sudah dipakai dengan payload request berbeda',
        );
      }

      if (existing.status === 'processing') {
        throw new AppError(
          409,
          'IDEMPOTENCY_IN_PROGRESS',
          'Request dengan Idempotency-Key ini masih diproses',
        );
      }

      res.setHeader('Idempotency-Replayed', 'true');
      return res.status(existing.responseStatus ?? 200).json(existing.responseBody);
    }

    const expiresAt = new Date(Date.now() + IDEMPOTENCY_TTL_MS);

    try {
      await IdempotencyRecord.create({
        workspaceId,
        key: rawKey,
        requestHash,
        status: 'processing',
        expiresAt,
      });
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 11000) {
        throw new AppError(
          409,
          'IDEMPOTENCY_IN_PROGRESS',
          'Request dengan Idempotency-Key ini sedang diproses',
        );
      }
      throw err;
    }

    const originalJson = res.json.bind(res);
    let finalized = false;

    res.json = ((payload: unknown) => {
      if (!finalized) {
        finalized = true;
        const statusCode = res.statusCode;
        const persist =
          statusCode >= 200 && statusCode < 300
            ? IdempotencyRecord.updateOne(
                { workspaceId, key: rawKey },
                {
                  $set: {
                    status: 'completed',
                    responseStatus: statusCode,
                    responseBody: payload,
                  },
                },
              )
            : // Request gagal (4xx/5xx): bebaskan key agar bisa dicoba ulang setelah perbaikan input.
              IdempotencyRecord.deleteOne({ workspaceId, key: rawKey });

        void persist
          .catch(() => {})
          .finally(() => {
            originalJson(payload);
          });
        return res;
      }
      return originalJson(payload);
    }) as typeof res.json;

    res.on('close', () => {
      if (!finalized) {
        void IdempotencyRecord.deleteOne({ workspaceId, key: rawKey }).catch(() => {});
      }
    });

    next();
  };
}
