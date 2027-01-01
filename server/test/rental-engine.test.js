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
  'mongodb://127.0.0.1:27017/bizzlab_tenant_rental_test';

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

async function setupHimeka(owner) {
  const ws = (
    await send('post', '/api/v1/workspaces', owner.cookie, { name: 'Kos Himeka' }).expect(201)
  ).body.workspace;
  const pBase = `/api/v1/workspaces/${ws.id}/properties`;

  const prop = (
    await send('post', pBase, owner.cookie, {
      name: 'Kos Himeka 1',
      code: 'HMK1',
      settings: {
        defaultCheckInTime: '18:00',
        defaultCheckOutTime: '18:00',
        defaultTurnoverBufferMinutes: 0,
        allowStaffCheckOutWithDebt: false,
      },
    }).expect(201)
  ).body.property;

  const room = (
    await send('post', `${pBase}/${prop.id}/rooms`, owner.cookie, {
      roomCode: 'K001',
      name: 'Kamar 001',
    }).expect(201)
  ).body.room;

  const solo = (
    await send('post', `${pBase}/${prop.id}/rate-plans`, owner.cookie, {
      scope: 'PROPERTY',
      name: 'Solo',
      billingUnit: 'DAILY',
      durationValue: 1,
      basePrice: 95000,
      dailyRule: 'ROLLING_24H',
    }).expect(201)
  ).body.ratePlan;

  const sleepover = (
    await send('post', `${pBase}/${prop.id}/rate-plans`, owner.cookie, {
      scope: 'PROPERTY',
      name: 'Sleepover',
      billingUnit: 'DAILY',
      durationValue: 1,
      basePrice: 80000,
      dailyRule: 'ROLLING_24H',
    }).expect(201)
  ).body.ratePlan;

  const hourly = (
    await send('post', `${pBase}/${prop.id}/rate-plans`, owner.cookie, {
      scope: 'PROPERTY',
      name: 'Transit 3 Jam',
      billingUnit: 'HOURLY',
      durationValue: 3,
      basePrice: 50000,
    }).expect(201)
  ).body.ratePlan;

  const monthly = (
    await send('post', `${pBase}/${prop.id}/rate-plans`, owner.cookie, {
      scope: 'PROPERTY',
      name: 'Bulanan',
      billingUnit: 'MONTHLY',
      durationValue: 1,
      basePrice: 1500000,
      monthlyRule: 'CALENDAR_MONTH',
    }).expect(201)
  ).body.ratePlan;

  const debby = (
    await send('post', `/api/v1/workspaces/${ws.id}/tenants`, owner.cookie, {
      displayName: 'Debby',
      phone: '081234567890',
    }).expect(201)
  ).body.tenant;

  return { ws, prop, room, solo, sleepover, hourly, monthly, debby };
}

describe('Milestone 4 — Module A Rental Engine, Multi-Duration, Room Lock & Dashboard', () => {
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
      'roomtypes',
      'rooms',
      'rateplans',
      'catalogitems',
      'counters',
      'tenants',
      'ledgerentries',
      'payments',
      'paymentallocations',
      'chargeallocationstates',
      'depositledgers',
      'rentaltransactions',
      'idempotencyrecords',
      'auditlogs',
    ]) {
      await mongoose.connection.collection(col).deleteMany({});
    }
  });

  after(disconnectDatabase);

  test('Multi-duration quote (Hourly/Daily/Monthly) + Extend In-Place (Solo -> Sleepover) + Auto-FIFO Sync + Debt Policy', async () => {
    const owner = await login('owner@himeka.test', 'Himeka');
    const staff = await login('staff@himeka.test', 'Kasir');
    const { ws, prop, room, solo, sleepover, hourly, monthly, debby } =
      await setupHimeka(owner);

    const inv = await send('post', `/api/v1/workspaces/${ws.id}/invitations`, owner.cookie, {
      email: staff.email,
      role: 'staff',
    }).expect(201);
    await send('post', '/api/v1/invitations/accept', staff.cookie, {
      token: inv.body.link.split('#token=')[1],
    }).expect(200);

    const rBase = `/api/v1/workspaces/${ws.id}/rentals`;

    // 1. Quote Hourly (1 Jan 08:00 -> 20:00 = 12 jam = 4 x 3 jam = Rp 200.000)
    const qHourly = await send('post', `${rBase}/quote`, staff.cookie, {
      propertyId: prop.id,
      roomId: room.id,
      ratePlanId: hourly.id,
      checkInAt: '2026-01-01T08:00:00+07:00',
      checkOutAt: '2026-01-01T20:00:00+07:00',
    }).expect(200);
    assert.equal(qHourly.body.available, true);
    assert.equal(qHourly.body.pricing.unitCount, 4);
    assert.equal(qHourly.body.pricing.subtotal, 200000);

    // 2. Quote Monthly (15 Jan -> 15 Feb = 1 bulan kalender = Rp 1.500.000)
    const qMonthly = await send('post', `${rBase}/quote`, staff.cookie, {
      propertyId: prop.id,
      roomId: room.id,
      ratePlanId: monthly.id,
      checkInAt: '2026-01-15T14:00:00+07:00',
      checkOutAt: '2026-02-15T14:00:00+07:00',
    }).expect(200);
    assert.equal(qMonthly.body.pricing.unitCount, 1);
    assert.equal(qMonthly.body.pricing.subtotal, 1500000);

    // Staff TIDAK boleh manual price override (403)
    await send('post', rBase, staff.cookie, {
      propertyId: prop.id,
      roomId: room.id,
      tenantId: debby.id,
      ratePlanId: solo.id,
      checkInAt: '2026-11-21T18:00:00+07:00',
      checkOutAt: '2026-11-22T18:00:00+07:00',
      manualUnitPrice: 50000,
    }, { 'Idempotency-Key': 'rent-override-fail' }).expect(403);

    // 3. Buat sewa Solo 1 malam (checkInImmediately = true)
    const created = await send('post', rBase, staff.cookie, {
      propertyId: prop.id,
      roomId: room.id,
      tenantId: debby.id,
      ratePlanId: solo.id,
      checkInAt: '2026-11-21T18:00:00+07:00',
      checkOutAt: '2026-11-22T18:00:00+07:00',
      checkInImmediately: true,
    }, { 'Idempotency-Key': 'rent-solo-01' }).expect(201);

    const rentalId = created.body.rental.id;
    assert.equal(created.body.rental.bookingStatus, 'CHECKED_IN');
    assert.equal(created.body.rental.billingSummary.totalBilled, 95000);
    assert.equal(created.body.rental.billingSummary.paymentStatus, 'UNPAID');
    assert.equal(created.body.tenant.balanceSummary.outstandingBalance, 95000);

    // Price Snapshot Lock: ubah tarif Solo menjadi Rp 120.000 -> transaksi lama TETAP Rp 95.000!
    await send(
      'patch',
      `/api/v1/workspaces/${ws.id}/properties/${prop.id}/rate-plans/${solo.id}`,
      owner.cookie,
      { basePrice: 120000 },
    ).expect(200);

    // 4. Extend In-Place (Opsi A): perpanjang 2 malam dengan paket Sleepover (Rp 80.000 x 2 = Rp 160.000)
    const extended = await send('post', `${rBase}/${rentalId}/extend`, staff.cookie, {
      newCheckOutAt: '2026-11-24T18:00:00+07:00',
      ratePlanId: sleepover.id,
    }, { 'Idempotency-Key': 'ext-sleepover-01' }).expect(200);

    assert.equal(extended.body.rental.segments.length, 2);
    assert.equal(extended.body.rental.segments[0].unitPriceSnapshot, 95000);
    assert.equal(extended.body.rental.segments[1].ratePlanNameSnapshot, 'Sleepover');
    assert.equal(extended.body.rental.segments[1].subtotal, 160000);
    assert.equal(extended.body.rental.billingSummary.totalBilled, 255000);
    assert.equal(extended.body.tenant.balanceSummary.outstandingBalance, 255000);

    // 5. Bayar rapel Rp 255.000 di Module B (Client Ledger) -> status sewa otomatis menjadi PAID!
    await send('post', `/api/v1/workspaces/${ws.id}/tenants/${debby.id}/payments`, staff.cookie, {
      propertyId: prop.id,
      amount: 255000,
      method: 'QRIS',
      paidAt: '2026-11-24T12:00:00+07:00',
    }, { 'Idempotency-Key': 'pay-rapel-255k' }).expect(201);

    const rentalPaid = await send('get', `${rBase}/${rentalId}`, staff.cookie).expect(200);
    assert.equal(rentalPaid.body.rental.billingSummary.totalPaid, 255000);
    assert.equal(rentalPaid.body.rental.billingSummary.paymentStatus, 'PAID');

    // 6. Tambah Denda Late Check-Out Rp 30.000 -> status kembali PARTIAL
    await send('post', `${rBase}/${rentalId}/late-fee`, staff.cookie, {
      amount: 30000,
      entryDate: '2026-11-12T20:00:00+07:00',
    }, { 'Idempotency-Key': 'late-fee-30k' }).expect(201);

    // Kebijakan properti allowStaffCheckOutWithDebt = false -> Staff ditolak 403!
    const staffOut = await send('post', `${rBase}/${rentalId}/check-out`, staff.cookie, {
      nextRoomStatus: 'CLEANING',
    }).expect(403);
    assert.equal(staffOut.body.error.code, 'DEBT_CHECKOUT_NOT_ALLOWED');

    // Owner boleh check-out dengan tunggakan -> kamar berubah ke CLEANING, hutang tetap di Ledger
    const ownerOut = await send('post', `${rBase}/${rentalId}/check-out`, owner.cookie, {
      nextRoomStatus: 'CLEANING',
    }).expect(200);
    assert.equal(ownerOut.body.checkedOutWithDebt, true);
    assert.equal(ownerOut.body.rental.bookingStatus, 'CHECKED_OUT');

    // Dashboard Summary memverifikasi metrik operasional & finansial
    const dash = await send(
      'get',
      `/api/v1/workspaces/${ws.id}/dashboard/summary?propertyId=${prop.id}&from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z`,
      owner.cookie,
    ).expect(200);
    assert.equal(dash.body.occupancy.cleaningRooms, 1);
    assert.equal(dash.body.recognizedRevenue.roomRental, 255000);
    assert.equal(dash.body.recognizedRevenue.fees, 30000);
    assert.equal(dash.body.cashCollected.byMethod.QRIS, 255000);
    assert.equal(dash.body.receivables.totalOutstanding, 30000);
  });

  test('Room Lock Anti-Overlap Concurrency (2 booking bersamaan -> 1 sukses, 1 ditolak 409) & Back-to-Back + Cancel', async () => {
    const owner = await login('owner@himeka.test', 'Himeka');
    const { ws, prop, room, solo, debby } = await setupHimeka(owner);
    const tenant2 = (
      await send('post', `/api/v1/workspaces/${ws.id}/tenants`, owner.cookie, {
        displayName: 'Tamu 2',
      }).expect(201)
    ).body.tenant;

    const rBase = `/api/v1/workspaces/${ws.id}/rentals`;

    // 2 request booking paralel untuk kamar & jadwal SAMA PERSIS
    const [res1, res2] = await Promise.all([
      send('post', rBase, owner.cookie, {
        propertyId: prop.id,
        roomId: room.id,
        tenantId: debby.id,
        ratePlanId: solo.id,
        checkInAt: '2026-12-01T18:00:00+07:00',
        checkOutAt: '2026-12-02T18:00:00+07:00',
      }, { 'Idempotency-Key': 'race-book-01' }),
      send('post', rBase, owner.cookie, {
        propertyId: prop.id,
        roomId: room.id,
        tenantId: tenant2.id,
        ratePlanId: solo.id,
        checkInAt: '2026-12-01T18:00:00+07:00',
        checkOutAt: '2026-12-02T18:00:00+07:00',
      }, { 'Idempotency-Key': 'race-book-02' }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const winner = res1.status === 201 ? res1.body.rental : res2.body.rental;
    const otherTenantId = winner.tenantId === debby.id ? tenant2.id : debby.id;

    // Back-to-back check-out 18:00 -> check-in 18:00 (buffer = 0) HARUS DIIZINKAN
    const backToBack = await send('post', rBase, owner.cookie, {
      propertyId: prop.id,
      roomId: room.id,
      tenantId: otherTenantId,
      ratePlanId: solo.id,
      checkInAt: '2026-12-02T18:00:00+07:00',
      checkOutAt: '2026-12-03T18:00:00+07:00',
    }, { 'Idempotency-Key': 'back-to-back-01' }).expect(201);
    assert.equal(backToBack.body.rental.bookingStatus, 'RESERVED');

    // Batalkan reservasi pemenang -> charge di-reverse, slot tanggal 1-2 Des kembali kosong!
    const cancelled = await send('post', `${rBase}/${winner.id}/cancel`, owner.cookie, {
      reason: 'Tamu reschedule',
    }).expect(200);
    assert.equal(cancelled.body.rental.bookingStatus, 'CANCELLED');
    assert.equal(cancelled.body.tenant.balanceSummary.outstandingBalance, 0);

    // Slot 1-2 Des kini tersedia kembali
    const rebook = await send('post', rBase, owner.cookie, {
      propertyId: prop.id,
      roomId: room.id,
      tenantId: tenant2.id,
      ratePlanId: solo.id,
      checkInAt: '2026-12-01T18:00:00+07:00',
      checkOutAt: '2026-12-02T18:00:00+07:00',
    }, { 'Idempotency-Key': 'rebook-after-cancel' }).expect(201);
    assert.equal(rebook.body.rental.bookingStatus, 'RESERVED');
  });
});
