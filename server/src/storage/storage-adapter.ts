import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface PrivateStorageAdapter {
  put(key: string, encryptedData: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

const SAFE_KEY_RE = /^[a-f0-9-]{36}\.enc$/;

/**
 * Penyimpanan lokal terenkripsi di luar folder static public.
 * Abstraksi PrivateStorageAdapter memudahkan migrasi ke S3/Cloudflare R2 di production.
 */
export class LocalPrivateStorageAdapter implements PrivateStorageAdapter {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(key: string): string {
    if (!SAFE_KEY_RE.test(key)) {
      throw new Error('Kunci file storage tidak valid');
    }
    const target = path.resolve(this.baseDir, key);
    if (!target.startsWith(this.baseDir + path.sep)) {
      throw new Error('Path traversal terdeteksi');
    }
    return target;
  }

  async put(key: string, encryptedData: Buffer): Promise<void> {
    await mkdir(this.baseDir, { recursive: true });
    const filePath = this.resolveSafePath(key);
    await writeFile(filePath, encryptedData, { mode: 0o600 });
  }

  async get(key: string): Promise<Buffer> {
    const filePath = this.resolveSafePath(key);
    return readFile(filePath);
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    await rm(filePath, { force: true });
  }
}
