import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

import mongoose from 'mongoose';
import pino from 'pino';
import request from 'supertest';

import { createApp } from '../dist/app.js';
import { decodeEncryptionKey, loadEnv } from '../dist/config/env.js';
import { connectDatabase, disconnectDatabase } from '../dist/db/mongoose.js';
import { AuditLog } from '../dist/models/audit-log.js';
import { Invitation } from '../dist/models/invitation.js';
import { Membership } from '../dist/models/membership.js';
import { Property } from '../dist/models/property.js';
import { Session } from '../dist/models/session.js';
import { Tenant } from '../dist/models/tenant.js';
import { TenantPrivateProfile } from '../dist/models/tenant-private-profile.js';
import { TenantRegistrationToken } from '../dist/models/tenant-registration-token.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';
import { decryptField, encryptField } from '../dist/utils/pii-crypto.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_pii_test';

const TEST_STORAGE_DIR = path.join(os.tmpdir(), `blt-pii-test-${process.pid}`);
const PII_KEY_HEX =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  SESSION_SECRET: 'test-only-session-secret-0123456789-abcdef',
  PII_ENCRYPTION_KEY: PII_KEY_HEX,
  PRIVATE_STORAGE_DIR: TEST_STORAGE_DIR,
  AUTH_RATE_LIMIT_MAX: '100',
  PUBLIC_REG_RATE_LIMIT_MAX: '100',
});

const logger = pino({ level: 'silent' });
const app = createApp({
  env,
  logger,
  isReady: async () => true,
  mailer: { async send() {} },
});

const allModels = [
  User,
  Session,
  Workspace,
  Membership,
  Invitation,
  Property,
  Tenant,
  TenantPrivateProfile,
  TenantRegistrationToken,
  AuditLog,
];

// Minimal valid 1x1 PNG buffer (dimulai magic bytes 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const send = (method, urlPath, cookie, body, headers = {}) => {
  const req = request(app)
    [method](urlPath)
    .set('X-CSRF-Protection', '1')
    .set('Cookie', cookie ?? '');
  for (const [k, v] of Object.entries(headers)) {
    req.set(k, v);
  }
  return req.send(body);
};

async function login(email, name = 'Uji') {
  const password = 'kata-sandi-super-aman-1';
  await send('post', '/api/v1/auth/register', '', { name, email, password }).expect(202);
  await User.updateOne(
    { email: email.toLowerCase() },
    { $set: { emailVerifiedAt: new Date(), plan: 'pro' } },
  );
  const res = await send('post', '/api/v1/auth/login', '', { email, password }).expect(200);
  return {
    id: res.body.user.id,
    email,
    cookie: res.headers['set-cookie'].map((c) => c.split(';')[0]).join('; '),
  };
}

describe('Milestone 5 — PII Vault (AES-256-GCM) & Public Single-Use Daftar Pribadi', () => {
  before(async () => {
    await connectDatabase(env, logger);
    assert.match(mongoose.connection.name, /_test$/);
    await mongoose.connection.dropDatabase();
    for (const model of allModels) await model.createIndexes();
  });

  beforeEach(async () => {
    for (const col of [
      'users',
      'sessions',
      'workspaces',
      'memberships',
      'invitations',
      'properties',
      'tenants',
      'tenantprivateprofiles',
      'tenantregistrationtokens',
      'auditlogs',
    ]) {
      await mongoose.connection.collection(col).deleteMany({});
    }
    await rm(TEST_STORAGE_DIR, { recursive: true, force: true });
  });

  after(async () => {
    await rm(TEST_STORAGE_DIR, { recursive: true, force: true });
    await disconnectDatabase();
  });

  test('AES-256-GCM AAD menolak pemindahan ciphertext antar tenant/field', () => {
    const key = decodeEncryptionKey(PII_KEY_HEX);
    const enc = encryptField(key, '3271012345678901', 'ws1:tenant1:idNumber');
    assert.equal(decryptField(key, enc, 'ws1:tenant1:idNumber'), '3271012345678901');
    assert.throws(() => decryptField(key, enc, 'ws1:tenant2:idNumber'));
  });

  test('Alur lengkap Daftar Pribadi (Single-Use #token=, Enkripsi At-Rest, Magic-Byte Guard, RBAC & Audit Read)', async () => {
    const owner = await login('owner@himeka.test', 'Himeka');
    const staff = await login('staff@himeka.test', 'Kasir');
    const viewer = await login('viewer@himeka.test', 'Akuntan');

    const ws = (
      await send('post', '/api/v1/workspaces', owner.cookie, { name: 'Kos Himeka' }).expect(201)
    ).body.workspace;
    const prop = (
      await send('post', `/api/v1/workspaces/${ws.id}/properties`, owner.cookie, {
        name: 'Kos Himeka 1',
        code: 'HMK1',
      }).expect(201)
    ).body.property;
    const tenant = (
      await send('post', `/api/v1/workspaces/${ws.id}/tenants`, owner.cookie, {
        displayName: 'Debby',
        phone: '081234567890',
      }).expect(201)
    ).body.tenant;

    // Undang staff & viewer
    for (const [u, role] of [
      [staff, 'staff'],
      [viewer, 'viewer'],
    ]) {
      const inv = await send('post', `/api/v1/workspaces/${ws.id}/invitations`, owner.cookie, {
        email: u.email,
        role,
      }).expect(201);
      await send('post', '/api/v1/invitations/accept', u.cookie, {
        token: inv.body.link.split('#token=')[1],
      }).expect(200);
    }

    const tBase = `/api/v1/workspaces/${ws.id}/tenants/${tenant.id}`;

    // 1. Staff membuat link Daftar Pribadi (#token= single-use)
    const linkRes = await send('post', `${tBase}/registration-link`, staff.cookie, {
      propertyId: prop.id,
      ttlHours: 24,
    }).expect(201);

    assert.match(linkRes.body.link, /\/daftar-pribadi#token=/);
    const rawToken = linkRes.body.link.split('#token=')[1];

    // DB tidak boleh menyimpan token mentah
    const tokenDoc = await TenantRegistrationToken.findOne({ tenantId: tenant.id }).lean();
    assert.ok(tokenDoc);
    assert.notEqual(tokenDoc.tokenHash, rawToken);

    // 2. Public Verify (write-only info: hanya nama properti & displayName)
    const verifyRes = await request(app)
      .get('/api/v1/public/tenant-registration/verify')
      .set('X-Registration-Token', rawToken)
      .expect(200);
    assert.equal(verifyRes.body.valid, true);
    assert.equal(verifyRes.body.propertyName, 'Kos Himeka 1');
    assert.equal(verifyRes.body.tenantDisplayName, 'Debby');
    assert.equal(verifyRes.body.idNumber, undefined);

    // 3. Magic-byte spoofing ditolak 400 (HTML disamarkan sebagai base64 KTP)
    const fakeHtml = Buffer.from('<script>alert("xss")</script>').toString('base64');
    const spoofRes = await request(app)
      .post('/api/v1/public/tenant-registration/submit')
      .set('X-CSRF-Protection', '1')
      .set('X-Registration-Token', rawToken)
      .send({
        fullLegalName: 'Debby Kusuma',
        idType: 'KTP',
        idNumber: '3271012345678901',
        idDocumentBase64: fakeHtml,
      })
      .expect(400);
    assert.equal(spoofRes.body.error.code, 'INVALID_FILE_TYPE');

    // 4. Submit valid oleh Tenant (termasuk PNG KTP asli)
    await request(app)
      .post('/api/v1/public/tenant-registration/submit')
      .set('X-CSRF-Protection', '1')
      .set('X-Registration-Token', rawToken)
      .send({
        fullLegalName: 'Debby Kusuma',
        idType: 'KTP',
        idNumber: '3271012345678901',
        address: 'Jl. Melati No. 12, Jakarta',
        dateOfBirth: '1999-05-14',
        emergencyContactName: 'Ibu Debby',
        emergencyContactPhone: '081999888777',
        idDocumentBase64: VALID_PNG.toString('base64'),
      })
      .expect(201);

    // 5. Single-Use Replay Protection: link yang sudah dipakai langsung ditolak 410!
    await request(app)
      .get('/api/v1/public/tenant-registration/verify')
      .set('X-Registration-Token', rawToken)
      .expect(410);
    await request(app)
      .post('/api/v1/public/tenant-registration/submit')
      .set('X-CSRF-Protection', '1')
      .set('X-Registration-Token', rawToken)
      .send({
        fullLegalName: 'Hacker',
        idType: 'KTP',
        idNumber: '9999999999999999',
      })
      .expect(410);

    // 6. Verifikasi enkripsi at-rest di MongoDB & disk (NOL plaintext!)
    const rawProfile = await TenantPrivateProfile.findOne({ tenantId: tenant.id }).lean();
    assert.ok(rawProfile);
    assert.match(rawProfile.idNumberEnc, /^v1:/);
    assert.ok(!rawProfile.idNumberEnc.includes('3271012345678901'));
    assert.ok(!rawProfile.fullLegalNameEnc.includes('Debby Kusuma'));
    assert.equal(rawProfile.idNumberMasked, '••••••••••••8901');

    const diskFile = await readFile(path.join(TEST_STORAGE_DIR, rawProfile.idDocumentFileKey));
    assert.notEqual(diskFile.subarray(0, 8).toString('hex'), VALID_PNG.subarray(0, 8).toString('hex'));

    // 7. Data Umum (GET /tenants/:id) hanya menampilkan hasPrivateProfile=true tanpa bocor PII
    const pubTenant = await send('get', tBase, staff.cookie).expect(200);
    assert.equal(pubTenant.body.tenant.hasPrivateProfile, true);
    assert.equal(pubTenant.body.tenant.idNumber, undefined);
    assert.equal(pubTenant.body.tenant.fullLegalName, undefined);

    // 8. RBAC: staff & viewer DIBLOKIR (403) mengakses PII Vault & dokumen KTP
    await send('get', `${tBase}/private-profile`, staff.cookie).expect(403);
    await send('get', `${tBase}/private-profile/id-document`, staff.cookie).expect(403);
    await send('get', `${tBase}/private-profile`, viewer.cookie).expect(403);

    // 9. Owner bisa membaca PII terdekripsi & mengunduh KTP asli + tercatat di AuditLog!
    const piiRes = await send('get', `${tBase}/private-profile`, owner.cookie).expect(200);
    assert.equal(piiRes.body.privateProfile.fullLegalName, 'Debby Kusuma');
    assert.equal(piiRes.body.privateProfile.idNumber, '3271012345678901');
    assert.equal(piiRes.body.privateProfile.address, 'Jl. Melati No. 12, Jakarta');
    assert.equal(piiRes.body.privateProfile.hasIdDocument, true);

    const docRes = await request(app)
      .get(`${tBase}/private-profile/id-document`)
      .set('Cookie', owner.cookie)
      .expect(200);
    assert.equal(docRes.headers['content-type'], 'image/png');
    assert.equal(docRes.headers['x-content-type-options'], 'nosniff');
    assert.match(docRes.headers['content-disposition'], /attachment;/);
    assert.deepEqual(docRes.body, VALID_PNG);

    // Verifikasi AuditLog mencatat self_registered, viewed, dan document_downloaded (tanpa bocor NIK)
    const auditActions = (
      await AuditLog.find({ workspaceId: ws.id }).lean()
    ).map((a) => a.action);
    assert.ok(auditActions.includes('tenant_pii.self_registered'));
    assert.ok(auditActions.includes('tenant_pii.viewed'));
    assert.ok(auditActions.includes('tenant_pii.document_downloaded'));

    const auditJson = JSON.stringify(await AuditLog.find({ workspaceId: ws.id }).lean());
    assert.ok(!auditJson.includes('3271012345678901'), 'NIK tidak boleh pernah masuk AuditLog!');
  });
});
