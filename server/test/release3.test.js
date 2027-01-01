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
import { ChargeAllocationState } from '../dist/models/charge-allocation-state.js';
import { Counter } from '../dist/models/counter.js';
import { DepositLedger } from '../dist/models/deposit-ledger.js';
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
import { StockMovement } from '../dist/models/stock-movement.js';
import { Tenant } from '../dist/models/tenant.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_release3_test';

const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: uri,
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
  StockMovement,
  Expense,
  Counter,
  Tenant,
  LedgerEntry,
  Payment,
  PaymentAllocation,
  ChargeAllocationState,
  DepositLedger,
  RentalTransaction,
  IdempotencyRecord,
  AuditLog,
];

const send = (method, path, cookie, body, headers = {}) => {
  const req = request(app)
    [method](path)
    .set('X-CSRF-Protection', '1')
    .set('Cookie', cookie ?? '');
  for (const [k, v] of Object.entries(headers)) {
    req.set(k, v);
  }
  return req.send(body);
};

async function login(email, name = 'Uji R3') {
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

describe('Release 3 — Financial Reports, Analytics & Secure CSV Export', () => {
  before(async () => {
    await connectDatabase(env, logger);
    for (const m of allModels) {
      await m.createIndexes();
    }
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    for (const m of allModels) {
      await m.createIndexes();
    }
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  test('R3.1 Laporan P&L, Rate Plan Mix, RBAC (staff 403, viewer scoped), CSV Formula Injection Guard & AuditLog', async () => {
    const owner = await login('owner.r3@bizzlab.id', 'Owner R3');
    const staff = await login('staff.r3@bizzlab.id', 'Staff R3');
    const viewer = await login('viewer.r3@bizzlab.id', 'Viewer R3');

    const ws = (
      await send('post', '/api/v1/workspaces', owner.cookie, { name: 'Kos Himeka R3' }).expect(201)
    ).body.workspace;
    const base = `/api/v1/workspaces/${ws.id}`;
    const pBase = `${base}/properties`;

    const propA = (
      await send('post', pBase, owner.cookie, { name: 'Kos Himeka 1', code: 'HMK1' }).expect(201)
    ).body.property;
    const propB = (
      await send('post', pBase, owner.cookie, { name: 'Kos Himeka 2', code: 'HMK2' }).expect(201)
    ).body.property;

    await Membership.create({
      workspaceId: ws.id,
      userId: staff.id,
      role: 'staff',
      assignedPropertyIds: [propA.id],
    });
    await Membership.create({
      workspaceId: ws.id,
      userId: viewer.id,
      role: 'viewer',
      assignedPropertyIds: [propA.id],
    });

    const roomA = (
      await send('post', `${pBase}/${propA.id}/rooms`, owner.cookie, {
        roomCode: 'K001',
        name: 'Kamar 001',
      }).expect(201)
    ).body.room;
    const roomB = (
      await send('post', `${pBase}/${propB.id}/rooms`, owner.cookie, {
        roomCode: 'B001',
        name: 'Kamar B001',
      }).expect(201)
    ).body.room;

    const soloPlan = (
      await send('post', `${pBase}/${propA.id}/rate-plans`, owner.cookie, {
        scope: 'PROPERTY',
        name: 'Solo',
        billingUnit: 'DAILY',
        durationValue: 1,
        basePrice: 95_000,
      }).expect(201)
    ).body.ratePlan;

    const sleepoverPlan = (
      await send('post', `${pBase}/${propA.id}/rate-plans`, owner.cookie, {
        scope: 'PROPERTY',
        name: 'Sleepover',
        billingUnit: 'DAILY',
        durationValue: 1,
        basePrice: 80_000,
      }).expect(201)
    ).body.ratePlan;

    const propBPlan = (
      await send('post', `${pBase}/${propB.id}/rate-plans`, owner.cookie, {
        scope: 'PROPERTY',
        name: 'Bulanan B',
        billingUnit: 'MONTHLY',
        durationValue: 1,
        basePrice: 1_000_000,
      }).expect(201)
    ).body.ratePlan;

    // Sengaja gunakan payload CSV injection di nama tenant & deskripsi expense untuk menguji sanitasi OWASP!
    const tenant = (
      await send('post', `${base}/tenants`, owner.cookie, {
        displayName: '=CMD|" /C calc"!A0',
        phone: '081234567890',
      }).expect(201)
    ).body.tenant;

    // Rental di PropA: Solo (1 malam Rp 95.000) + Extend Sleepover (1 malam Rp 80.000) + bayar Rp 175.000
    const rA = (
      await send(
        'post',
        `${base}/rentals`,
        owner.cookie,
        {
          propertyId: propA.id,
          roomId: roomA.id,
          tenantId: tenant.id,
          ratePlanId: soloPlan.id,
          bookingDate: '2026-11-05T10:00:00+07:00',
          checkInAt: '2026-11-05T18:00:00+07:00',
          checkOutAt: '2026-11-06T18:00:00+07:00',
          checkInImmediately: true,
        },
        { 'Idempotency-Key': 'r3-rent-a1' },
      ).expect(201)
    ).body.rental;

    await send(
      'post',
      `${base}/rentals/${rA.id}/extend`,
      owner.cookie,
      {
        newCheckOutAt: '2026-11-07T18:00:00+07:00',
        ratePlanId: sleepoverPlan.id,
      },
      { 'Idempotency-Key': 'r3-ext-a1' },
    ).expect(200);

    await send(
      'post',
      `${base}/tenants/${tenant.id}/payments`,
      owner.cookie,
      {
        propertyId: propA.id,
        amount: 175_000,
        method: 'QRIS',
        paidAt: '2026-11-06T12:00:00+07:00',
        allocationMode: 'AUTO_FIFO',
      },
      { 'Idempotency-Key': 'r3-pay-a1' },
    ).expect(201);

    // Pengeluaran PropA Rp 50.000 dengan deskripsi formula injection
    await send(
      'post',
      `${base}/expenses`,
      owner.cookie,
      {
        propertyId: propA.id,
        category: 'UTILITIES',
        description: '+SUM(1,2) Token Listrik',
        amount: 50_000,
        method: 'CASH',
        expenseDate: '2026-11-06T14:00:00+07:00',
      },
      { 'Idempotency-Key': 'r3-exp-a1' },
    ).expect(201);

    // Rental di PropB (Rp 1.000.000) — tidak boleh terlihat oleh viewer yang hanya punya akses PropA!
    await send(
      'post',
      `${base}/rentals`,
      owner.cookie,
      {
        propertyId: propB.id,
        roomId: roomB.id,
        tenantId: tenant.id,
        ratePlanId: propBPlan.id,
        bookingDate: '2026-11-05T10:00:00+07:00',
        checkInAt: '2026-11-05T18:00:00+07:00',
        checkOutAt: '2026-12-05T18:00:00+07:00',
        checkInImmediately: true,
      },
      { 'Idempotency-Key': 'r3-rent-b1' },
    ).expect(201);

    const qs = 'from=2026-11-01T00:00:00Z&to=2026-11-30T23:59:59Z';

    // Staff ditolak 403 untuk seluruh endpoint laporan
    await send('get', `${base}/reports/overview?${qs}`, staff.cookie).expect(403);
    await send('get', `${base}/reports/export?dataset=cashflow&${qs}`, staff.cookie).expect(403);

    // Owner melihat gabungan PropA + PropB
    const ownerRep = (
      await send('get', `${base}/reports/overview?${qs}`, owner.cookie).expect(200)
    ).body;
    assert.equal(ownerRep.period.granularity, 'DAY');
    assert.equal(ownerRep.summary.cashIn, 175_000);
    assert.equal(ownerRep.summary.totalExpenses, 50_000);
    assert.equal(ownerRep.summary.netCashFlow, 125_000);
    assert.equal(ownerRep.summary.recognizedRevenue.netRevenue, 1_175_000);
    assert.equal(ownerRep.byProperty.length, 2);

    // Viewer hanya melihat PropA (Rp 175.000 revenue, Solo & Sleepover mix, 0 data PropB)
    const viewerRep = (
      await send('get', `${base}/reports/overview?${qs}`, viewer.cookie).expect(200)
    ).body;
    assert.equal(viewerRep.byProperty.length, 1);
    assert.equal(viewerRep.byProperty[0].propertyCode, 'HMK1');
    assert.equal(viewerRep.summary.recognizedRevenue.netRevenue, 175_000);
    assert.equal(viewerRep.summary.netOperatingProfit, 125_000);
    assert.equal(viewerRep.byRatePlan.length, 2);
    const planNames = viewerRep.byRatePlan.map((p) => p.name).sort();
    assert.deepEqual(planNames, ['Sleepover', 'Solo']);

    // Rentang tanggal terlalu besar (> 366 hari) ditolak 400
    await send(
      'get',
      `${base}/reports/overview?from=2025-01-01T00:00:00Z&to=2026-12-31T00:00:00Z`,
      owner.cookie,
    ).expect(400);

    // Uji ekspor CSV cashflow & expenses: UTF-8 BOM + Formula Injection neutralized + AuditLog tercatat
    const expCsvRes = await send(
      'get',
      `${base}/reports/export?dataset=expenses&propertyId=${propA.id}&${qs}`,
      owner.cookie,
    ).expect(200);
    assert.match(expCsvRes.headers['content-type'], /text\/csv/);
    assert.ok(expCsvRes.text.startsWith('\uFEFF'), 'Harus menyertakan UTF-8 BOM');
    assert.ok(
      expCsvRes.text.includes("'+SUM(1,2) Token Listrik"),
      'Formula injection +SUM(...) harus dinetralkan dengan prefix apostrof',
    );

    const recCsvRes = await send(
      'get',
      `${base}/reports/export?dataset=receivables&${qs}`,
      owner.cookie,
    ).expect(200);
    assert.ok(
      recCsvRes.text.includes(`"'=CMD|"" /C calc""!A0"`),
      'Formula injection =CMD|... harus dinetralkan dan di-quote RFC-4180',
    );

    // Pastikan AuditLog merekam aksi report.exported
    const auditExports = await AuditLog.find({
      workspaceId: ws.id,
      action: 'report.exported',
    }).lean();
    assert.equal(auditExports.length, 2);
  });
});
