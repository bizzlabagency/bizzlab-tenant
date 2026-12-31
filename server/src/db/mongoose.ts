import mongoose from 'mongoose';
import type { Logger } from 'pino';

import type { AppEnv } from '../config/env.js';

// Field di luar schema pada filter query menghasilkan error,
// mencegah filter kosong yang berpotensi membocorkan data workspace lain.
mongoose.set('strictQuery', 'throw');

// Mencegah operator NoSQL injection (mis. { email: { $ne: null } }).
// Operator yang memang disengaja wajib dibungkus mongoose.trusted().
mongoose.set('sanitizeFilter', true);

export async function connectDatabase(
  { MONGODB_URI, NODE_ENV }: Pick<AppEnv, 'MONGODB_URI' | 'NODE_ENV'>,
  logger: Logger,
): Promise<void> {
  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB terputus');
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB tersambung kembali');
  });

  await mongoose.connect(MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
    autoIndex: NODE_ENV !== 'production',
  });

  const database = mongoose.connection.name;
  logger.info({ database }, `MongoDB tersambung (database: ${database})`);
}

export const disconnectDatabase = (): Promise<void> => {
  return mongoose.disconnect();
};

export async function isDatabaseReady(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1) {
    return false;
  }

  const db = mongoose.connection.db;
  if (!db) {
    return false;
  }

  try {
    await db.admin().command({ ping: 1 }, { timeoutMS: 2000 });
    return true;
  } catch {
    return false;
  }
}
