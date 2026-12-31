import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import mongoose from 'mongoose';
import pino from 'pino';
import request from 'supertest';

import { createApp } from '../dist/app.js';
import { loadEnv } from '../dist/config/env.js';
import { connectDatabase, disconnectDatabase } from '../dist/db/mongoose.js';
import { AuthToken } from '../dist/models/auth-token.js';
import { Session } from '../dist/models/session.js';
import { User } from '../dist/models/user.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_auth_test';

const TEST_SESSION_SECRET = 'test-only-session-secret-0123456789-abcdef';
const TEST_PII_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  SESSION_SECRET: TEST_SESSION_SECRET,
  PII_ENCRYPTION_KEY: TEST_PII_KEY,
  AUTH_RATE_LIMIT_MAX: '100',
});

const logger = pino({ level: 'silent' });
const models = [User, Session, AuthToken];

const cookiesOf = (res) =>
  (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; ');

const extractHashToken = (text, path) => {
  const escaped = path.replaceAll('/', '\\/');
  const match = text.match(new RegExp(`${escaped}#token=([^\\s"']+)`));
  return match?.[1] ?? null;
};

describe('Milestone 1 — Security Core & Auth', () => {
  const sent = [];
  const mailer = {
    async send(message) {
      sent.push(message);
    },
  };
  const app = createApp({
    env,
    logger,
    isReady: async () => true,
    mailer,
  });

  before(async () => {
    await connectDatabase(env, logger);
    assert.match(mongoose.connection.name, /_test$/);
    await mongoose.connection.dropDatabase();
    for (const model of models) await model.createIndexes();
  });

  beforeEach(async () => {
    sent.length = 0;
    for (const model of models) await model.deleteMany({});
  });

  after(disconnectDatabase);

  test('loadEnv menolak PII_ENCRYPTION_KEY tidak valid atau sama dengan SESSION_SECRET', () => {
    assert.throws(
      () =>
        loadEnv({
          NODE_ENV: 'test',
          MONGODB_URI: uri,
          SESSION_SECRET: TEST_SESSION_SECRET,
          PII_ENCRYPTION_KEY: 'terlalu-pendek-dan-bukan-32-byte-hex-key',
        }),
      /PII_ENCRYPTION_KEY/,
    );

    assert.throws(
      () =>
        loadEnv({
          NODE_ENV: 'test',
          MONGODB_URI: uri,
          SESSION_SECRET: TEST_PII_KEY,
          PII_ENCRYPTION_KEY: TEST_PII_KEY,
        }),
      /harus berbeda dari SESSION_SECRET/,
    );
  });

  test('security headers & CSRF protection aktif', async () => {
    const health = await request(app).get('/health/live').expect(200);
    assert.equal(health.headers['x-powered-by'], undefined);
    assert.ok(health.headers['x-request-id']);
    assert.equal(health.headers['referrer-policy'], 'no-referrer');
    assert.ok(health.headers['content-security-policy']);
    assert.ok(health.headers['permissions-policy']);

    // Mutasi tanpa X-CSRF-Protection ditolak 403
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'kata-sandi-panjang-1' })
      .expect(403);

    // Mutasi dari Origin asing ditolak 403
    await request(app)
      .post('/api/v1/auth/login')
      .set('X-CSRF-Protection', '1')
      .set('Origin', 'https://evil.example')
      .send({ email: 'a@example.com', password: 'kata-sandi-panjang-1' })
      .expect(403);
  });

  test('register -> verify email -> login (cookie blt_*) -> refresh rotation & reuse detection', async () => {
    const account = {
      name: 'Himeka Owner',
      email: 'himeka@example.com',
      password: 'kata-sandi-super-aman-1',
    };

    await request(app)
      .post('/api/v1/auth/register')
      .set('X-CSRF-Protection', '1')
      .send(account)
      .expect(202);

    assert.equal(sent.length, 1);
    const verifyToken = extractHashToken(sent[0].text, '/verify-email');
    assert.ok(verifyToken, 'Token verifikasi harus dikirim via #token=');

    // Belum verifikasi -> login ditolak 403
    await request(app)
      .post('/api/v1/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: account.email, password: account.password })
      .expect(403);

    // Verifikasi email
    await request(app)
      .post('/api/v1/auth/verify-email')
      .set('X-CSRF-Protection', '1')
      .send({ token: verifyToken })
      .expect(200);

    // Token single-use tidak bisa dipakai ulang
    await request(app)
      .post('/api/v1/auth/verify-email')
      .set('X-CSRF-Protection', '1')
      .send({ token: verifyToken })
      .expect(400);

    // Login berhasil & mengeluarkan cookie blt_access / blt_refresh (bukan bl_*)
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: account.email, password: account.password })
      .expect(200);

    assert.equal(loginRes.body.user.email, account.email);
    assert.equal(loginRes.body.user.passwordHash, undefined);

    const initialCookies = cookiesOf(loginRes);
    assert.match(initialCookies, /blt_access=/);
    assert.match(initialCookies, /blt_refresh=/);

    // Cek /me
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', initialCookies)
      .expect(200);

    // Rotasi refresh token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-CSRF-Protection', '1')
      .set('Cookie', initialCookies)
      .expect(200);

    const rotatedCookies = cookiesOf(refreshRes);
    assert.notEqual(rotatedCookies, initialCookies);

    // Reuse detection: memakai refresh token lama mencabut seluruh sesi!
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-CSRF-Protection', '1')
      .set('Cookie', initialCookies)
      .expect(401);
    assert.equal(reuseRes.body.error.code, 'TOKEN_REUSE_DETECTED');

    // Sesi yang sudah dirotasi ikut hangus karena dianggap dicuri
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', rotatedCookies)
      .expect(401);
  });
});
