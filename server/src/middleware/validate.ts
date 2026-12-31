import type { RequestHandler } from 'express';
import { z } from 'zod';

import { AppError } from '../utils/app-error.js';

type RequestPart = 'body' | 'params' | 'query';

export type ValidationSchemas = Partial<Record<RequestPart, z.ZodType>>;
export type ValidatedRequest = Partial<Record<RequestPart, unknown>>;

declare global {
  namespace Express {
    interface Request {
      validated?: ValidatedRequest;
    }
  }
}

/**
 * Validasi request menggunakan Zod (wajib gunakan z.strictObject() untuk body
 * agar field asing/mass-assignment ditolak).
 */
export const validate =
  (schemas: ValidationSchemas): RequestHandler =>
  (req, _res, next) => {
    const validated: ValidatedRequest = {};
    const details: Array<{ path: string; message: string }> = [];

    for (const [part, schema] of Object.entries(schemas)) {
      const requestPart = part as RequestPart;
      const result = schema.safeParse(req[requestPart] ?? {});

      if (result.success) {
        validated[requestPart] = result.data;
      } else {
        details.push(
          ...result.error.issues.map((issue) => ({
            path: [requestPart, ...issue.path].join('.'),
            message: issue.message,
          })),
        );
      }
    }

    if (details.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Input tidak valid', details);
    }

    req.validated = validated;
    next();
  };
