import { randomBytes } from 'node:crypto';
import argon2, { type HashOptions } from 'argon2';

// Parameter minimum yang direkomendasikan OWASP untuk Argon2id.
const OPTIONS: HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export const hashPassword = (password: string): Promise<string> => {
  return argon2.hash(password, OPTIONS);
};

// Dipakai saat user tidak ditemukan agar waktu respons login tetap konsisten (anti-enumeration).
const dummyHash = await hashPassword(randomBytes(32).toString('hex'));

export async function verifyPassword(
  hash: string | null | undefined,
  password: string,
): Promise<boolean> {
  const matches = await argon2.verify(hash ?? dummyHash, password);
  return Boolean(hash) && matches;
}
