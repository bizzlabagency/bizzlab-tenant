import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import mongoose from 'mongoose';
import pino from 'pino';
import request from 'supertest';

import { createApp } from '../dist/app.js';
import { loadEnv } from '../dist/config/env.js';
import { connectDatabase, disconnectDatabase } from '../dist/db/mongoose.js';
import { AuditLog } from '../dist/models/audit-log.js';
import { CatalogItem } from '../dist/models/catalog-item.js';
import { Invitation } from '../dist/models/invitation.js';
import { Membership } from '../dist/models/membership.js';
import { Property } from '../dist/models/property.js';
import { RatePlan } from '../dist/models/rate-plan.js';
import { Room } from '../dist/models/room.js';
import { RoomType } from '../dist/models/room-type.js';
import { Session } from '../dist/models/session.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_master_test';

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

const models = [
  User,
  Session,
  Workspace,
  Membership,
  Invitation,
  Property,
  RoomType,
  Room,
  RatePlan,
  CatalogItem,
];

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

describe('Milestone 2 — Property, Room, RatePlan & Catalog Master', () => {
  before(async () => {
    await connectDatabase(env, logger);
    assert.match(mongoose.connection.name, /_test$/);
    await mongoose.connection.dropDatabase();
    for (const model of [...models, AuditLog]) await model.createIndexes();
  });

  beforeEach(async () => {
    for (const model of models) await model.deleteMany({});
    await mongoose.connection.collection('auditlogs').deleteMany({});
  });

  after(disconnectDatabase);

  test('skenario Kos Himeka: multi-property, room, rate plans (Solo/Sleepover/Hourly/Monthly) & katalog jajanan', async () => {
    const owner = await login('owner@himeka.test', 'Himeka');
    const ws = (
      await send('post', '/api/v1/workspaces', owner.cookie, { name: 'Himeka Group' }).expect(201)
    ).body.workspace;

    const pBase = `/api/v1/workspaces/${ws.id}/properties`;

    // Buat Property 1 (Kos Himeka 1)
    const prop1 = (
      await send('post', pBase, owner.cookie, {
        name: 'Kos Himeka 1',
        code: 'HMK1',
        settings: {
          defaultCheckInTime: '18:00',
          defaultCheckOutTime: '18:00',
          allowStaffCheckOutWithDebt: true,
        },
      }).expect(201)
    ).body.property;

    assert.equal(prop1.code, 'HMK1');
    assert.equal(prop1.settings.defaultCheckInTime, '18:00');

    // Kode properti duplikat dalam workspace ditolak 409
    await send('post', pBase, owner.cookie, {
      name: 'Duplikat',
      code: 'hmk1',
    }).expect(409);

    // Buat RoomType & Room K001
    const rt = (
      await send('post', `${pBase}/${prop1.id}/room-types`, owner.cookie, {
        name: 'Standard AC',
        facilities: ['AC', 'Wi-Fi', 'Kasur Queen'],
      }).expect(201)
    ).body.roomType;

    const room = (
      await send('post', `${pBase}/${prop1.id}/rooms`, owner.cookie, {
        roomCode: 'k001',
        name: 'Kamar 001',
        roomTypeId: rt.id,
        floor: '1',
      }).expect(201)
    ).body.room;
    assert.equal(room.roomCode, 'K001');
    assert.equal(room.operationalStatus, 'AVAILABLE');

    // Rate Plan: Solo (ROOM-specific), Sleepover (ROOM_TYPE), Transit 3 Jam (PROPERTY), Bulanan (PROPERTY)
    await send('post', `${pBase}/${prop1.id}/rate-plans`, owner.cookie, {
      scope: 'ROOM',
      targetId: room.id,
      name: 'Solo',
      billingUnit: 'DAILY',
      durationValue: 1,
      basePrice: 95000,
      dailyRule: 'ROLLING_24H',
    }).expect(201);

    await send('post', `${pBase}/${prop1.id}/rate-plans`, owner.cookie, {
      scope: 'ROOM_TYPE',
      targetId: rt.id,
      name: 'Sleepover',
      billingUnit: 'DAILY',
      durationValue: 1,
      basePrice: 80000,
      dailyRule: 'ROLLING_24H',
    }).expect(201);

    await send('post', `${pBase}/${prop1.id}/rate-plans`, owner.cookie, {
      scope: 'PROPERTY',
      name: 'Transit 3 Jam',
      billingUnit: 'HOURLY',
      durationValue: 3,
      basePrice: 50000,
      lateFeePerHour: 15000,
    }).expect(201);

    await send('post', `${pBase}/${prop1.id}/rate-plans`, owner.cookie, {
      scope: 'PROPERTY',
      name: 'Bulanan Standar',
      billingUnit: 'MONTHLY',
      durationValue: 1,
      basePrice: 1500000,
      monthlyRule: 'CALENDAR_MONTH',
    }).expect(201);

    // Query rate plans yang berlaku untuk kamar K001 harus mengembalikan keempatnya
    const plansRes = await send(
      'get',
      `${pBase}/${prop1.id}/rate-plans?roomId=${room.id}&activeOnly=true`,
      owner.cookie,
    ).expect(200);
    assert.equal(plansRes.body.ratePlans.length, 4);

    // Katalog Jajanan
    await send('post', `${pBase}/${prop1.id}/catalog-items`, owner.cookie, {
      name: 'Mie Instan',
      category: 'FOOD_AND_BEVERAGE',
      unitPrice: 4000,
      unitLabel: 'porsi',
    }).expect(201);
    await send('post', `${pBase}/${prop1.id}/catalog-items`, owner.cookie, {
      name: 'Pringles',
      category: 'FOOD_AND_BEVERAGE',
      unitPrice: 15000,
      unitLabel: 'kaleng',
    }).expect(201);

    const catRes = await send(
      'get',
      `${pBase}/${prop1.id}/catalog-items?category=FOOD_AND_BEVERAGE`,
      owner.cookie,
    ).expect(200);
    assert.equal(catRes.body.catalogItems.length, 2);

    // AuditLog tercatat untuk semua pembuatan master data
    const auditCount = await AuditLog.countDocuments({ workspaceId: ws.id });
    assert.ok(auditCount >= 10);
  });

  test('property-level RBAC scope, cross-property reference guard & cross-workspace 404', async () => {
    const owner = await login('owner@himeka.test', 'Owner');
    const staff = await login('staff@himeka.test', 'Kasir Cabang 1');
    const viewer = await login('viewer@himeka.test', 'Akuntan');
    const outsider = await login('outsider@other.test', 'Outsider');

    const ws = (
      await send('post', '/api/v1/workspaces', owner.cookie, { name: 'Himeka Group' }).expect(201)
    ).body.workspace;
    const pBase = `/api/v1/workspaces/${ws.id}/properties`;

    const propA = (
      await send('post', pBase, owner.cookie, { name: 'Kos Himeka 1', code: 'HMK1' }).expect(201)
    ).body.property;
    const propB = (
      await send('post', pBase, owner.cookie, { name: 'Kos Himeka 2', code: 'HMK2' }).expect(201)
    ).body.property;

    const rtB = (
      await send('post', `${pBase}/${propB.id}/room-types`, owner.cookie, {
        name: 'VIP Cabang 2',
      }).expect(201)
    ).body.roomType;

    // Cross-property injection guard: tidak boleh assign roomType milik propB ke room di propA!
    await send('post', `${pBase}/${propA.id}/rooms`, owner.cookie, {
      roomCode: 'K001',
      name: 'Kamar 1',
      roomTypeId: rtB.id,
    }).expect(404);

    const roomA = (
      await send('post', `${pBase}/${propA.id}/rooms`, owner.cookie, {
        roomCode: 'K001',
        name: 'Kamar 1',
      }).expect(201)
    ).body.room;

    // Undang staff khusus untuk propA saja
    const invStaff = await send('post', `/api/v1/workspaces/${ws.id}/invitations`, owner.cookie, {
      email: staff.email,
      role: 'staff',
      assignedPropertyIds: [propA.id],
    }).expect(201);
    await send('post', '/api/v1/invitations/accept', staff.cookie, {
      token: invStaff.body.link.split('#token=')[1],
    }).expect(200);

    // Undang viewer untuk semua properti
    const invViewer = await send('post', `/api/v1/workspaces/${ws.id}/invitations`, owner.cookie, {
      email: viewer.email,
      role: 'viewer',
    }).expect(201);
    await send('post', '/api/v1/invitations/accept', viewer.cookie, {
      token: invViewer.body.link.split('#token=')[1],
    }).expect(200);

    // Staff hanya melihat propA di list properties
    const staffList = await send('get', pBase, staff.cookie).expect(200);
    assert.equal(staffList.body.properties.length, 1);
    assert.equal(staffList.body.properties[0].id, propA.id);

    // Staff bisa baca propA & ubah status kebersihan kamar propA, tapi TIDAK bisa ubah master kamar/tarif
    await send('get', `${pBase}/${propA.id}/rooms`, staff.cookie).expect(200);
    const statusRes = await send(
      'patch',
      `${pBase}/${propA.id}/rooms/${roomA.id}/status`,
      staff.cookie,
      { operationalStatus: 'CLEANING' },
    ).expect(200);
    assert.equal(statusRes.body.room.operationalStatus, 'CLEANING');

    await send('post', `${pBase}/${propA.id}/rooms`, staff.cookie, {
      roomCode: 'K002',
      name: 'Ilegal',
    }).expect(403);

    // Staff diblokir (403) mengakses propB!
    await send('get', `${pBase}/${propB.id}`, staff.cookie).expect(403);
    await send('get', `${pBase}/${propB.id}/rooms`, staff.cookie).expect(403);

    // Viewer bisa baca propB, tapi diblokir (403) mengubah status kamar
    await send('get', `${pBase}/${propB.id}`, viewer.cookie).expect(200);
    await send(
      'patch',
      `${pBase}/${propA.id}/rooms/${roomA.id}/status`,
      viewer.cookie,
      { operationalStatus: 'AVAILABLE' },
    ).expect(403);

    // Outsider mendapat 404 (anti-enumeration)
    await send('get', `${pBase}/${propA.id}`, outsider.cookie).expect(404);
  });
});
