import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';

import { AppError } from '../utils/app-error.js';

interface ErrorDetails extends Error {
  type?: string;
  status?: number;
  code?: number;
}

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (!(err instanceof Error)) {
    return new AppError(
      500,
      'INTERNAL_ERROR',
      'Terjadi kesalahan pada server',
    );
  }

  const error = err as ErrorDetails;

  if (error.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'JSON tidak valid');
  }

  if (error.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Payload terlalu besar');
  }

  if (err instanceof mongoose.Error.CastError) {
    return new AppError(400, 'INVALID_VALUE', 'Nilai tidak valid');
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return new AppError(400, 'VALIDATION_ERROR', 'Input tidak valid');
  }

  if (error.code === 11000) {
    return new AppError(409, 'CONFLICT', 'Data sudah ada');
  }

  if (
    error.status !== undefined &&
    error.status >= 400 &&
    error.status < 500
  ) {
    return new AppError(
      error.status,
      'BAD_REQUEST',
      'Request tidak valid',
    );
  }

  return new AppError(
    500,
    'INTERNAL_ERROR',
    'Terjadi kesalahan pada server',
  );
}

export function notFound(): never {
  throw new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const { status, code, message, details } = toAppError(err);

  if (status >= 500) {
    req.log.error({ err }, 'Request gagal');
  }

  res.status(status).json({
    error: {
      code,
      message,
      details,
      requestId: req.id,
    },
  });
};
