import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import mongoose from 'mongoose';
import pino from 'pino';
import request from 'supertest';

import { createApp } from '../dist/app.js';
import { loadEnv } from '../dist/config/env.js';
import { connectDatabase, disconnectDatabase } from '../dist/db/mongoose.js';
import { AuditLog } from '../dist/models/audit-log.js';
import { IdempotencyRecord } from '../dist/models/idempotency-record.js';
import { Invitation } from '../dist/models/invitation.js';
import { Membership } from '../dist/models/membership.js';
import { Session } from '../dist/models/session.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';
import { diffChanges } from '../dist/services/audit.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_ws_test';

const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  SESSION_SECRET: 'test-only-session-secret-0123456789-abcdef',
  PII_ENCRYPTION_KEY:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  AUTH_RATE_LIMIT_MAX: '100',
});

const logger = pino({ level: 'silent' });
const app = createApp({
  env,
  logger,
  isReady: async () => true,
  mailer: { async send() {} },
});

const BASE = '/api/v1/workspaces';
const models = [User, Session, Workspace, Membership, Invitation, IdempotencyRecord];

const send = (method, path, cookie, body) =>
  request(app)
    [method](path)
    .set('X-CSRF-Protection', '1')
    .set('Cookie', cookie ?? '')
    .send(body);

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

describe('Milestone 1 — Isolated Workspace, 4-Role RBAC & Immutable AuditLog', () => {
  before(async () => {
    await connectDatabase(env, logger);
    assert.match(mongoose.connection.name, /_test$/);
    await mongoose.connection.dropDatabase();
    for (const model of [...models, AuditLog]) await model.createIndexes();
  });

  beforeEach(async () => {
    for (const model of models) await model.deleteMany({});
    // Bersihkan koleksi audit langsung via driver untuk isolasi antar test
    await mongoose.connection.collection('auditlogs').deleteMany({});
  });

  after(disconnectDatabase);

  test('isolasi workspace mengembalikan 404 untuk non-member & menolak field asing', async () => {
    const owner = await login('owner@himeka.test', 'Owner');
    const outsider = await login('outsider@other.test', 'Outsider');

    // Field asing ditolak Zod strictObject
    await send('post', BASE, owner.cookie, { name: 'Kos Himeka', role: 'owner' }).expect(400);

    const wsRes = await send('post', BASE, owner.cookie, { name: 'Kos Himeka' }).expect(201);
    const ws = wsRes.body.workspace;
    assert.equal(ws.role, 'owner');
    assert.equal(ws.assignedPropertyIds, null);

    // Outsider selalu mendapat 404 (anti-enumeration)
    await send('get', `${BASE}/${ws.id}`, outsider.cookie).expect(404);
    await send('patch', `${BASE}/${ws.id}`, outsider.cookie, { name: 'Hack' }).expect(404);
    await send('get', `${BASE}/${ws.id}/members`, outsider.cookie).expect(404);
    await send('get', `${BASE}/${ws.id}/audit-logs`, outsider.cookie).expect(404);

    const outsiderList = await send('get', BASE, outsider.cookie).expect(200);
    assert.deepEqual(outsiderList.body.workspaces, []);
  });

  test('RBAC 4 role + assignedPropertyIds + proteksi audit log & last owner', async () => {
    const owner = await login('owner@himeka.test', 'Owner');
    const admin = await login('admin@himeka.test', 'Admin');
    const staff = await login('staff@himeka.test', 'Kasir');
    const viewer = await login('viewer@himeka.test', 'Akuntan');

    const propA = new mongoose.Types.ObjectId().toString();
    const ws = (await send('post', BASE, owner.cookie, { name: 'Kos Himeka' }).expect(201))
      .body.workspace;

    // Owner mengundang Admin
    const invAdmin = await send('post', `${BASE}/${ws.id}/invitations`, owner.cookie, {
      email: admin.email,
      role: 'admin',
    }).expect(201);
    const adminToken = invAdmin.body.link.split('#token=')[1];
    await send('post', '/api/v1/invitations/accept', admin.cookie, {
      token: adminToken,
    }).expect(200);

    // Admin TIDAK boleh mengundang admin lain (403), tapi BOLEH mengundang staff dengan property scope
    await send('post', `${BASE}/${ws.id}/invitations`, admin.cookie, {
      email: 'admin2@himeka.test',
      role: 'admin',
    }).expect(403);

    const invStaff = await send('post', `${BASE}/${ws.id}/invitations`, admin.cookie, {
      email: staff.email,
      role: 'staff',
      assignedPropertyIds: [propA],
    }).expect(201);
    const staffToken = invStaff.body.link.split('#token=')[1];
    await send('post', '/api/v1/invitations/accept', staff.cookie, {
      token: staffToken,
    }).expect(200);

    // Admin mengundang viewer
    const invViewer = await send('post', `${BASE}/${ws.id}/invitations`, admin.cookie, {
      email: viewer.email,
      role: 'viewer',
    }).expect(201);
    const viewerToken = invViewer.body.link.split('#token=')[1];
    await send('post', '/api/v1/invitations/accept', viewer.cookie, {
      token: viewerToken,
    }).expect(200);

    // Cek staff memiliki assignedPropertyIds terikat propA
    const staffWs = await send('get', `${BASE}/${ws.id}`, staff.cookie).expect(200);
    assert.equal(staffWs.body.workspace.role, 'staff');
    assert.deepEqual(staffWs.body.workspace.assignedPropertyIds, [propA]);

    // Staff diblokir membuka audit-logs (403); owner/admin/viewer boleh (200)
    await send('get', `${BASE}/${ws.id}/audit-logs`, staff.cookie).expect(403);
    const auditRes = await send('get', `${BASE}/${ws.id}/audit-logs`, viewer.cookie).expect(200);
    assert.ok(auditRes.body.auditLogs.length >= 4);

    // Last Owner tidak dapat diturunkan rolenya (409 LAST_OWNER)
    await send('patch', `${BASE}/${ws.id}/members/${owner.id}`, owner.cookie, {
      role: 'admin',
    }).expect(409);
  });

  test('AuditLog strictly append-only dan menyensor key sensitif/PII', async () => {
    const owner = await login('owner@himeka.test', 'Owner');
    const ws = (await send('post', BASE, owner.cookie, { name: 'Kos Himeka' }).expect(201))
      .body.workspace;

    const log = await AuditLog.findOne({ workspaceId: ws.id });
    assert.ok(log, 'AuditLog workspace.created harus tercatat');

    // Semua mutasi / delete pada AuditLog wajib ditolak
    await assert.rejects(() => AuditLog.updateOne({ _id: log._id }, { $set: { action: 'tampered' } }), /append-only/);
    await assert.rejects(() => AuditLog.deleteOne({ _id: log._id }), /append-only/);
    await assert.rejects(() => AuditLog.findOneAndDelete({ _id: log._id }), /append-only/);

    // Sensor PII & secret pada diffChanges
    const diff = diffChanges(
      { name: 'Debby', nik: '327100001', passwordHash: 'abc' },
      { name: 'Debby S', nik: '327100002', passwordHash: 'xyz' },
      ['name', 'nik', 'passwordHash'],
    );
    assert.deepEqual(Object.keys(diff), ['name']);
  });
});
