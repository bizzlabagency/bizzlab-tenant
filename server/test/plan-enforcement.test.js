import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

import mongoose from 'mongoose';
import pino from 'pino';
import request from 'supertest';

import { createApp } from '../dist/app.js';
import { loadEnv } from '../dist/config/env.js';
import { connectDatabase, disconnectDatabase } from '../dist/db/mongoose.js';
import { AuditLog } from '../dist/models/audit-log.js';
import { CatalogItem } from '../dist/models/catalog-item.js';
import { ChargeAllocationState } from '../dist/models/charge-allocation-state.js';
import { Counter } from '../dist/models/counter.js';
import { Expense } from '../dist/models/expense.js';
import { IdempotencyRecord } from '../dist/models/idempotency-record.js';
import { Invitation } from '../dist/models/invitation.js';
import { LedgerEntry } from '../dist/models/ledger-entry.js';
import { Membership } from '../dist/models/membership.js';
import { Payment } from '../dist/models/payment.js';
import { PaymentAllocation } from '../dist/models/payment-allocation.js';
import { Property } from '../dist/models/property.js';
import { RatePlan } from '../dist/models/rate-plan.js';
import { RentalTransaction } from '../dist/models/rental-transaction.js';
import { Room } from '../dist/models/room.js';
import { RoomType } from '../dist/models/room-type.js';
import { Session } from '../dist/models/session.js';
import { Tenant } from '../dist/models/tenant.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_plans_test';
const storageDir = path.join(
  tmpdir(),
  `blt-plans-test-${Date.now()}-${Math.random().toString(16).slice(2)}`,
);

const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  PRIVATE_STORAGE_DIR: storageDir,
  SUPER_ADMIN_EMAILS: 'superadmin@bizzlab.id',
  SESSION_SECRET: 'test-only-session-secret-0123456789-abcdef',
  PII_ENCRYPTION_KEY:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  AUTH_RATE_LIMIT_MAX: '100',
  RATE_LIMIT_MAX: '500',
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
  RoomType,
  Room,
  RatePlan,
  CatalogItem,
  Tenant,
  LedgerEntry,
  ChargeAllocationState,
  Payment,
  PaymentAllocation,
  RentalTransaction,
  Expense,
  Counter,
  IdempotencyRecord,
  AuditLog,
];

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const send = (method, urlPath, cookie, body, headers = {}) => {
  const req = request(app)
    [method](urlPath)
    .set('X-CSRF-Protection', '1')
    .set('Cookie', cookie ?? '');
  for (const [k, v] of Object.entries(headers)) req.set(k, v);
  return req.send(body);
};

async function login(email, name) {
  const password = 'kata-sandi-super-aman-1';
  await send('post', '/api/v1/auth/register', '', { name, email, password }).expect(202);
  await User.updateOne(
    { email: email.toLowerCase() },
    { $set: { emailVerifiedAt: new Date() } },
  );
  const res = await send('post', '/api/v1/auth/login', '', { email, password }).expect(200);
  return {
    id: res.body.user.id,
    user: res.body.user,
    cookie: res.headers['set-cookie'].map((c) => c.split(';')[0]).join('; '),
  };
}

describe('SaaS Plan Enforcement — Free (Permanent) vs Pro Plan (Rp 199.000/bulan/akun)', () => {
  before(async () => {
    await connectDatabase(env, logger);
    for (const m of allModels) await m.createIndexes();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    for (const m of allModels) await m.createIndexes();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
    rmSync(storageDir, { recursive: true, force: true });
  });

  test('Free enforces 1 workspace, 1 property, 10 active rooms, Default Light only, and Pro feature gates; Super-Admin upgrade unlocks all per-account', async () => {
    const superAdmin = await login('superadmin@bizzlab.id', 'Super Admin');
    const owner = await login('free-owner@kos.id', 'Owner Gratis');

    assert.equal(superAdmin.user.isSuperAdmin, true);
    assert.equal(owner.user.isSuperAdmin, false);
    assert.equal(owner.user.plan, 'free');
    assert.equal(owner.user.theme, 'default');

    // Non-super-admin cannot see admin accounts endpoint (404)
    await send('get', '/api/v1/admin/accounts', owner.cookie).expect(404);

    // 1. Free allows 1 workspace, blocks 2nd workspace
    const ws1 = (
      await send('post', '/api/v1/workspaces', owner.cookie, { name: 'Kos Gratis 1' }).expect(201)
    ).body.workspace;

    const ws2 = await send('post', '/api/v1/workspaces', owner.cookie, {
      name: 'Kos Gratis 2',
    }).expect(403);
    assert.equal(ws2.body.error.code, 'PLAN_LIMIT_REACHED');

    // 2. Free allows 1 property, blocks 2nd property
    const prop1 = (
      await send('post', `/api/v1/workspaces/${ws1.id}/properties`, owner.cookie, {
        name: 'Cabang 1',
        code: 'CB1',
      }).expect(201)
    ).body.property;

    const prop2 = await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/properties`,
      owner.cookie,
      { name: 'Cabang 2', code: 'CB2' },
    ).expect(403);
    assert.equal(prop2.body.error.code, 'PLAN_LIMIT_REACHED');

    // 3. Free allows exactly 10 active rooms, blocks 11th room
    let firstRoomId = '';
    for (let i = 1; i <= 10; i += 1) {
      const rRes = await send(
        'post',
        `/api/v1/workspaces/${ws1.id}/properties/${prop1.id}/rooms`,
        owner.cookie,
        { roomCode: `K${String(i).padStart(2, '0')}`, name: `Kamar ${i}` },
      ).expect(201);
      if (i === 1) firstRoomId = rRes.body.room.id;
    }

    const room11 = await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/properties/${prop1.id}/rooms`,
      owner.cookie,
      { roomCode: 'K11', name: 'Kamar 11' },
    ).expect(403);
    assert.equal(room11.body.error.code, 'PLAN_LIMIT_REACHED');

    // 4. Free theme restricted to Default Light only
    await send('patch', '/api/v1/auth/theme', owner.cookie, { theme: 'default' }).expect(200);
    for (const proTheme of ['dark', 'executive', 'obsidian_gold', 'aurora']) {
      await send('patch', '/api/v1/auth/theme', owner.cookie, { theme: proTheme }).expect(403);
    }

    // 5. Free blocks Pro features: invite, reports/overview, export-excel, pii, stock, proof upload
    await send('post', `/api/v1/workspaces/${ws1.id}/invitations`, owner.cookie, {
      email: 'staff@kos.id',
      role: 'staff',
    }).expect(403);

    await send('get', `/api/v1/workspaces/${ws1.id}/reports/overview`, owner.cookie).expect(403);
    await send('get', `/api/v1/workspaces/${ws1.id}/reports/export-excel`, owner.cookie).expect(403);
    // CSV export remains FREE!
    await send(
      'get',
      `/api/v1/workspaces/${ws1.id}/reports/export?dataset=cashflow`,
      owner.cookie,
    ).expect(200);

    const tenant = (
      await send('post', `/api/v1/workspaces/${ws1.id}/tenants`, owner.cookie, {
        displayName: 'Budi',
      }).expect(201)
    ).body.tenant;

    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/tenants/${tenant.id}/registration-link`,
      owner.cookie,
      { propertyId: prop1.id },
    ).expect(403);

    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/properties/${prop1.id}/catalog-items`,
      owner.cookie,
      {
        name: 'Mie',
        category: 'FOOD_AND_BEVERAGE',
        unitPrice: 4000,
        trackStock: true,
        stockQuantity: 10,
      },
    ).expect(403);

    // Create 1 rental + payment without proof (FREE OK) vs with proof (403)
    const rate = (
      await send(
        'post',
        `/api/v1/workspaces/${ws1.id}/properties/${prop1.id}/rate-plans`,
        owner.cookie,
        {
          name: 'Harian',
          billingUnit: 'DAILY',
          durationValue: 1,
          basePrice: 100000,
          dailyRule: 'ROLLING_24H',
        },
      ).expect(201)
    ).body.ratePlan;

    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/rentals`,
      owner.cookie,
      {
        propertyId: prop1.id,
        roomId: firstRoomId,
        tenantId: tenant.id,
        ratePlanId: rate.id,
        checkInAt: '2027-01-01T14:00:00+07:00',
        checkOutAt: '2027-01-02T14:00:00+07:00',
        checkInImmediately: true,
      },
      { 'Idempotency-Key': 'free-rental-01' },
    ).expect(201);

    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/tenants/${tenant.id}/payments`,
      owner.cookie,
      {
        propertyId: prop1.id,
        amount: 50000,
        method: 'QRIS',
        allocationMode: 'AUTO_FIFO',
        proofFileBase64: `data:image/png;base64,${TINY_PNG.toString('base64')}`,
      },
      { 'Idempotency-Key': 'free-pay-proof-01' },
    ).expect(403);

    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/tenants/${tenant.id}/payments`,
      owner.cookie,
      {
        propertyId: prop1.id,
        amount: 50000,
        method: 'QRIS',
        allocationMode: 'AUTO_FIFO',
      },
      { 'Idempotency-Key': 'free-pay-ok-01' },
    ).expect(201);

    // Billing usage reflects Free limits accurately
    const billingFree = await send(
      'get',
      `/api/v1/workspaces/${ws1.id}/billing`,
      owner.cookie,
    ).expect(200);
    assert.equal(billingFree.body.account.plan, 'free');
    assert.equal(billingFree.body.usage.activeRooms, 10);
    assert.equal(billingFree.body.workspaceOwner.limits.maxActiveRoomsPerWorkspace, 10);

    // 6. Super-Admin upgrades account to Pro Plan (30 days)
    const adminList = await send(
      'get',
      '/api/v1/admin/accounts?search=free-owner',
      superAdmin.cookie,
    ).expect(200);
    assert.equal(adminList.body.accounts.length, 1);

    const upgradeRes = await send(
      'patch',
      `/api/v1/admin/accounts/${owner.id}/plan`,
      superAdmin.cookie,
      { plan: 'pro', durationDays: 30, note: 'Pembayaran Pro Rp 199.000 terverifikasi' },
    ).expect(200);
    assert.equal(upgradeRes.body.account.plan, 'pro');
    assert.ok(upgradeRes.body.account.planExpiresAt);

    // 7. Immediately unlocked: all 4 Pro themes, 11th room, 2nd property, 2nd workspace, Reports, Invite, Proof!
    for (const proTheme of ['dark', 'executive', 'obsidian_gold', 'aurora']) {
      const themeRes = await send('patch', '/api/v1/auth/theme', owner.cookie, {
        theme: proTheme,
      }).expect(200);
      assert.equal(themeRes.body.user.theme, proTheme);
    }

    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/properties/${prop1.id}/rooms`,
      owner.cookie,
      { roomCode: 'K11', name: 'Kamar 11 Pro' },
    ).expect(201);

    await send('post', `/api/v1/workspaces/${ws1.id}/properties`, owner.cookie, {
      name: 'Cabang 2 Pro',
      code: 'CB2',
    }).expect(201);

    await send('post', '/api/v1/workspaces', owner.cookie, {
      name: 'Workspace Bisnis 2 Pro',
    }).expect(201);

    await send('get', `/api/v1/workspaces/${ws1.id}/reports/overview`, owner.cookie).expect(200);

    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/tenants/${tenant.id}/payments`,
      owner.cookie,
      {
        propertyId: prop1.id,
        amount: 50000,
        method: 'BANK_TRANSFER',
        allocationMode: 'AUTO_FIFO',
        proofFileBase64: `data:image/png;base64,${TINY_PNG.toString('base64')}`,
      },
      { 'Idempotency-Key': 'pro-pay-proof-01' },
    ).expect(201);

    // 8. Expiry / Downgrade Anti-Lockout: expired plan falls back to free & default theme, existing 11 rooms stay readable
    await User.updateOne(
      { _id: owner.id },
      { $set: { planExpiresAt: new Date(Date.now() - 60_000) } },
    );

    const meAfterExpiry = await send('get', '/api/v1/auth/me', owner.cookie).expect(200);
    assert.equal(meAfterExpiry.body.user.plan, 'free');
    assert.equal(meAfterExpiry.body.user.theme, 'default');

    // Existing 11 rooms still readable (Anti-Lockout!)
    const roomsList = await send(
      'get',
      `/api/v1/workspaces/${ws1.id}/properties/${prop1.id}/rooms`,
      owner.cookie,
    ).expect(200);
    assert.equal(roomsList.body.rooms.length, 11);

    // Creating 12th room blocked again
    await send(
      'post',
      `/api/v1/workspaces/${ws1.id}/properties/${prop1.id}/rooms`,
      owner.cookie,
      { roomCode: 'K12', name: 'Kamar 12' },
    ).expect(403);
  });
});
