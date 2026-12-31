import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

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
import { IdempotencyRecord } from '../dist/models/idempotency-record.js';
import { LedgerEntry } from '../dist/models/ledger-entry.js';
import { Membership } from '../dist/models/membership.js';
import { Payment } from '../dist/models/payment.js';
import { PaymentAllocation } from '../dist/models/payment-allocation.js';
import { Property } from '../dist/models/property.js';
import { RatePlan } from '../dist/models/rate-plan.js';
import { RentalTransaction } from '../dist/models/rental-transaction.js';
import { Room } from '../dist/models/room.js';
import { Session } from '../dist/models/session.js';
import { Tenant } from '../dist/models/tenant.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_himeka_replay_test';

const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  SESSION_SECRET: 'test-only-session-secret-0123456789-abcdef',
  PII_ENCRYPTION_KEY:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  AUTH_RATE_LIMIT_MAX: '100',
  RATE_LIMIT_MAX: '1000',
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
  Property,
  Room,
  RatePlan,
  CatalogItem,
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

describe('Milestone 7 — Kos Himeka Full Business Replay (DEB01–DEB37 -> Rp 1,461,000)', () => {
  before(async () => {
    await connectDatabase(env, logger);
    assert.match(mongoose.connection.name, /_test$/);
    await mongoose.connection.dropDatabase();
    for (const model of allModels) await model.createIndexes();
  });

  after(disconnectDatabase);

  test('memutar ulang seluruh transaksi aktual Kos Himeka menghasilkan saldo & KPI presisi 100% cocok dengan Excel', async () => {
    // 1. Register, verify & login Owner Himeka
    const email = 'himeka@kos.test';
    const password = 'kata-sandi-super-aman-1';
    await send('post', '/api/v1/auth/register', '', {
      name: 'Himeka',
      email,
      password,
    }).expect(202);
    await User.updateOne({ email }, { $set: { emailVerifiedAt: new Date() } });
    const loginRes = await send('post', '/api/v1/auth/login', '', {
      email,
      password,
    }).expect(200);
    const cookie = loginRes.headers['set-cookie']
      .map((c) => c.split(';')[0])
      .join('; ');

    // 2. Setup Workspace, Property, Room K001, RatePlans (Solo 95k, Sleepover 80k), Katalog Jajanan & Tenant Debby
    const ws = (
      await send('post', '/api/v1/workspaces', cookie, {
        name: 'Kos Himeka Digital',
      }).expect(201)
    ).body.workspace;

    const pBase = `/api/v1/workspaces/${ws.id}/properties`;
    const prop = (
      await send('post', pBase, cookie, {
        name: 'Kos Himeka',
        code: 'HMK',
        settings: {
          defaultCheckInTime: '18:00',
          defaultCheckOutTime: '18:00',
          defaultTurnoverBufferMinutes: 0,
          allowStaffCheckOutWithDebt: true,
        },
      }).expect(201)
    ).body.property;

    const room = (
      await send('post', `${pBase}/${prop.id}/rooms`, cookie, {
        roomCode: 'K001',
        name: 'Kamar 001',
      }).expect(201)
    ).body.room;

    const solo = (
      await send('post', `${pBase}/${prop.id}/rate-plans`, cookie, {
        scope: 'PROPERTY',
        name: 'Solo',
        billingUnit: 'DAILY',
        durationValue: 1,
        basePrice: 95000,
        dailyRule: 'ROLLING_24H',
      }).expect(201)
    ).body.ratePlan;

    const sleepover = (
      await send('post', `${pBase}/${prop.id}/rate-plans`, cookie, {
        scope: 'PROPERTY',
        name: 'Sleepover',
        billingUnit: 'DAILY',
        durationValue: 1,
        basePrice: 80000,
        dailyRule: 'ROLLING_24H',
      }).expect(201)
    ).body.ratePlan;

    const cBase = `${pBase}/${prop.id}/catalog-items`;
    const mie = (await send('post', cBase, cookie, { name: 'Mie', category: 'FOOD_AND_BEVERAGE', unitPrice: 4000 }).expect(201)).body.catalogItem;
    const susu = (await send('post', cBase, cookie, { name: 'Susu', category: 'FOOD_AND_BEVERAGE', unitPrice: 3500 }).expect(201)).body.catalogItem;
    const pringles = (await send('post', cBase, cookie, { name: 'Pringles', category: 'FOOD_AND_BEVERAGE', unitPrice: 15000 }).expect(201)).body.catalogItem;
    const geprek = (await send('post', cBase, cookie, { name: 'Geprek', category: 'FOOD_AND_BEVERAGE', unitPrice: 12000 }).expect(201)).body.catalogItem;

    const debby = (
      await send('post', `/api/v1/workspaces/${ws.id}/tenants`, cookie, {
        displayName: 'Debby',
        phone: '081234567890',
      }).expect(201)
    ).body.tenant;

    const rBase = `/api/v1/workspaces/${ws.id}/rentals`;
    const tBase = `/api/v1/workspaces/${ws.id}/tenants/${debby.id}`;
    let kSeq = 1;
    const ik = (prefix) => `${prefix}-himeka-${String(kSeq++).padStart(4, '0')}`;

    const addAddon = (amount, dateIso, desc = 'Jajanan') =>
      send('post', `${tBase}/charges/addon`, cookie, {
        propertyId: prop.id,
        category: 'FOOD_AND_BEVERAGE',
        description: desc,
        entryDate: dateIso,
        lineItems: [{ customName: desc, unitPrice: amount, qty: 1 }],
      }, { 'Idempotency-Key': ik('add') }).expect(201);

    const pay = (amount, dateIso, overpaymentHandling) =>
      send('post', `${tBase}/payments`, cookie, {
        propertyId: prop.id,
        amount,
        method: 'QRIS',
        paidAt: dateIso,
        ...(overpaymentHandling ? { overpaymentHandling } : {}),
      }, { 'Idempotency-Key': ik('pay') }).expect(201);

    // --- Stay 1: DEB01-DEB06 (21 Nov – 27 Nov, 6 malam Solo, 1 transaksi dengan Extend In-Place!) ---
    const stay1 = (
      await send('post', rBase, cookie, {
        propertyId: prop.id,
        roomId: room.id,
        tenantId: debby.id,
        ratePlanId: solo.id,
        checkInAt: '2026-11-21T18:00:00+07:00',
        checkOutAt: '2026-11-22T18:00:00+07:00',
        checkInImmediately: true,
      }, { 'Idempotency-Key': ik('stay') }).expect(201)
    ).body.rental;
    await pay(100000, '2026-11-21T19:00:00+07:00', 'TIP'); // DEB01: 95k + 5k tip

    // DEB02
    await send('post', `${rBase}/${stay1.id}/extend`, cookie, {
      newCheckOutAt: '2026-11-23T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);
    await pay(100000, '2026-11-22T19:00:00+07:00', 'TIP'); // DEB02: 95k + 5k tip

    // DEB03
    await send('post', `${rBase}/${stay1.id}/extend`, cookie, {
      newCheckOutAt: '2026-11-24T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);
    await addAddon(35000, '2026-11-23T19:00:00+07:00');
    await pay(130000, '2026-11-23T20:00:00+07:00');

    // DEB04
    await send('post', `${rBase}/${stay1.id}/extend`, cookie, {
      newCheckOutAt: '2026-11-25T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);
    await addAddon(7000, '2026-11-24T19:00:00+07:00');
    await pay(102000, '2026-11-24T20:00:00+07:00');

    // DEB05 + DEB06 (2 malam Solo = 190k, bayar rapel 200k -> 10k Tip)
    await send('post', `${rBase}/${stay1.id}/extend`, cookie, {
      newCheckOutAt: '2026-11-27T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);
    await pay(200000, '2026-11-25T20:00:00+07:00', 'TIP');

    await send('post', `${rBase}/${stay1.id}/check-out`, cookie, {
      nextRoomStatus: 'AVAILABLE',
    }).expect(200);

    // --- Stay 2: DEB07–DEB37 (28 Nov – 29 Des, ganti paket Solo <-> Sleepover via Extend In-Place!) ---
    // DEB07-DEB09: 3 malam Sleepover (28 Nov - 1 Des = 240k) + Jajanan 25k -> Bayar 265k
    const stay2 = (
      await send('post', rBase, cookie, {
        propertyId: prop.id,
        roomId: room.id,
        tenantId: debby.id,
        ratePlanId: sleepover.id,
        checkInAt: '2026-11-28T18:00:00+07:00',
        checkOutAt: '2026-12-01T18:00:00+07:00',
        checkInImmediately: true,
      }, { 'Idempotency-Key': ik('stay') }).expect(201)
    ).body.rental;
    await addAddon(25000, '2026-11-30T19:00:00+07:00');
    await pay(265000, '2026-11-30T20:00:00+07:00');

    // DEB10-DEB12: 3 malam Solo (1 Des - 4 Des = 285k) + Jajanan 18k + 16k = 319k -> Bayar 400k (Credit 81k!)
    await send('post', `${rBase}/${stay2.id}/extend`, cookie, {
      newCheckOutAt: '2026-12-04T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);
    await addAddon(18000, '2026-12-01T19:00:00+07:00');
    await addAddon(16000, '2026-12-03T19:00:00+07:00');
    const p400 = await pay(400000, '2026-12-03T20:00:00+07:00', 'CREDIT_BALANCE');
    assert.equal(p400.body.tenant.balanceSummary.creditBalance, 81000);

    // DEB13-DEB16: 4 malam Solo (4 Des - 8 Des = 380k) -> Credit 81k otomatis memotong!
    await send('post', `${rBase}/${stay2.id}/extend`, cookie, {
      newCheckOutAt: '2026-12-08T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);

    // DEB17-DEB31: 15 malam Sleepover (8 Des - 23 Des = 1,200k)
    await send('post', `${rBase}/${stay2.id}/extend`, cookie, {
      newCheckOutAt: '2026-12-23T18:00:00+07:00',
      ratePlanId: sleepover.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);

    // DEB32: 1 malam Solo (23 Des - 24 Des = 95k) + Jajanan line-item (Mie*2+Susu*2+Pringles+Geprek = 42k)
    await send('post', `${rBase}/${stay2.id}/extend`, cookie, {
      newCheckOutAt: '2026-12-24T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);
    await send('post', `${tBase}/charges/addon`, cookie, {
      propertyId: prop.id,
      entryDate: '2026-12-23T19:00:00+07:00',
      lineItems: [
        { catalogItemId: mie.id, qty: 2 },
        { catalogItemId: susu.id, qty: 2 },
        { catalogItemId: pringles.id, qty: 1 },
        { catalogItemId: geprek.id, qty: 1 },
      ],
    }, { 'Idempotency-Key': ik('add') }).expect(201);

    // 24 Des: Bayar rapel parsial Rp 650.000
    await pay(650000, '2026-12-24T10:00:00+07:00');

    // DEB33-DEB37: 5 malam Solo (24 Des - 29 Des = 475k)
    await send('post', `${rBase}/${stay2.id}/extend`, cookie, {
      newCheckOutAt: '2026-12-29T18:00:00+07:00',
      ratePlanId: solo.id,
    }, { 'Idempotency-Key': ik('ext') }).expect(200);

    // --- VERIFIKASI AKHIR PRESISI 100% COCOK DENGAN EXCEL "01. Debby" ---
    const finalLedger = await send('get', `${tBase}/ledger`, cookie).expect(200);
    const s = finalLedger.body.tenant.balanceSummary;

    assert.equal(s.totalRoomRental, 3245000);
    assert.equal(s.totalAddons, 143000);
    assert.equal(s.totalTips, 20000);
    assert.equal(s.totalCharges + s.totalTips, 3408000);
    assert.equal(s.totalPayments, 1947000);
    assert.equal(s.outstandingBalance, 1461000);
    assert.equal(s.creditBalance, 0);
    assert.equal(s.accountStatus, 'OUTSTANDING');

    // Pastikan Running Balance baris terakhir identik dengan outstandingBalance
    const lastEntry = finalLedger.body.entries[finalLedger.body.entries.length - 1];
    assert.equal(lastEntry.runningBalanceAfter, 1461000);

    // Pastikan Stay 1 berstatus PAID penuh di Modul A (nol drift antara Modul A & Modul B!)
    const stay1Final = await send('get', `${rBase}/${stay1.id}`, cookie).expect(200);
    assert.equal(stay1Final.body.rental.billingSummary.paymentStatus, 'PAID');
  });
});
