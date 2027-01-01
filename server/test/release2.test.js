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
  'mongodb://127.0.0.1:27017/bizzlab_tenant_release2_test';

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

async function login(email, name = 'Uji R2') {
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

async function setupWorkspaceWithStaff() {
  const owner = await login('owner.r2@bizzlab.id', 'Owner R2');
  const staff = await login('staff.r2@bizzlab.id', 'Staff R2');

  const ws = (
    await send('post', '/api/v1/workspaces', owner.cookie, { name: 'Kos Himeka R2' }).expect(201)
  ).body.workspace;

  const pBase = `/api/v1/workspaces/${ws.id}/properties`;
  const propA = (
    await send('post', pBase, owner.cookie, { name: 'Kos A', code: 'KOSA' }).expect(201)
  ).body.property;
  const propB = (
    await send('post', pBase, owner.cookie, { name: 'Kos B', code: 'KOSB' }).expect(201)
  ).body.property;

  // Staff hanya diberi akses ke propA
  await Membership.create({
    workspaceId: ws.id,
    userId: staff.id,
    role: 'staff',
    assignedPropertyIds: [propA.id],
  });

  const roomA = (
    await send('post', `${pBase}/${propA.id}/rooms`, owner.cookie, {
      roomCode: 'A101',
      name: 'Kamar A101',
    }).expect(201)
  ).body.room;

  const tenant = (
    await send('post', `/api/v1/workspaces/${ws.id}/tenants`, owner.cookie, {
      displayName: 'Debby',
      phone: '081234567890',
    }).expect(201)
  ).body.tenant;

  return { owner, staff, ws, propA, propB, roomA, tenant };
}

describe('Release 2 — Expenses, Inventory Stock, Recurring Billing & Notifications', () => {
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

  test('R2.1 Pengeluaran: create, idempotency, RBAC void, anti hard-delete, dan Net Cash Flow / P&L', async () => {
    const { owner, staff, ws, propA, tenant } = await setupWorkspaceWithStaff();
    const base = `/api/v1/workspaces/${ws.id}`;

    // Buat tagihan + pembayaran masuk Rp 500.000
    await send(
      'post',
      `${base}/tenants/${tenant.id}/charges/addon`,
      owner.cookie,
      {
        propertyId: propA.id,
        lineItems: [{ customName: 'Sewa Awal', qty: 1, unitPrice: 500_000 }],
      },
      { 'Idempotency-Key': 'r2-chg-0001' },
    ).expect(201);

    await send(
      'post',
      `${base}/tenants/${tenant.id}/payments`,
      owner.cookie,
      {
        propertyId: propA.id,
        amount: 500_000,
        method: 'BANK_TRANSFER',
        allocationMode: 'AUTO_FIFO',
      },
      { 'Idempotency-Key': 'r2-pay-0001' },
    ).expect(201);

    // Staff mencatat pengeluaran listrik Rp 150.000
    const exp1 = (
      await send(
        'post',
        `${base}/expenses`,
        staff.cookie,
        {
          propertyId: propA.id,
          category: 'UTILITIES',
          description: 'Token Listrik Bulanan',
          amount: 150_000,
          method: 'BANK_TRANSFER',
          vendor: 'PLN',
        },
        { 'Idempotency-Key': 'r2-exp-0001' },
      ).expect(201)
    ).body.expense;

    assert.match(exp1.expenseCode, /^EXP-/);
    assert.equal(exp1.status, 'RECORDED');

    // Catat pengeluaran salah Rp 50.000 -> staff tidak boleh void (403), owner boleh void
    const exp2 = (
      await send(
        'post',
        `${base}/expenses`,
        owner.cookie,
        {
          propertyId: propA.id,
          category: 'OTHER',
          description: 'Input Salah',
          amount: 50_000,
          method: 'CASH',
        },
        { 'Idempotency-Key': 'r2-exp-0002' },
      ).expect(201)
    ).body.expense;

    await send('post', `${base}/expenses/${exp2.id}/void`, staff.cookie, {
      reason: 'Coba void oleh staff',
    }).expect(403);

    const voided = (
      await send('post', `${base}/expenses/${exp2.id}/void`, owner.cookie, {
        reason: 'Nominal duplikat',
      }).expect(200)
    ).body.expense;
    assert.equal(voided.status, 'VOIDED');

    // Hard-delete Expense harus ditolak di level Mongoose pre-hook
    await assert.rejects(
      () => Expense.deleteOne({ _id: exp1.id }),
      /Expense tidak boleh dihapus/,
    );

    // Verifikasi ringkasan cashflow & dashboard (exp2 yang void tidak ikut dihitung)
    const summary = (
      await send('get', `${base}/expenses/summary?propertyId=${propA.id}`, owner.cookie).expect(200)
    ).body;
    assert.equal(summary.totalCashIn, 500_000);
    assert.equal(summary.totalExpenses, 150_000);
    assert.equal(summary.netCashFlow, 350_000);
    assert.equal(summary.recognizedRevenue, 500_000);
    assert.equal(summary.netOperatingProfit, 350_000);
    assert.equal(summary.byCategory.UTILITIES, 150_000);

    const dash = (
      await send('get', `${base}/dashboard/summary?propertyId=${propA.id}`, owner.cookie).expect(200)
    ).body;
    assert.equal(dash.expenses.total, 150_000);
    assert.equal(dash.cashFlow.netCashFlow, 350_000);
  });

  test('R2.2 Inventori Stok: restock->expense, auto-deduct add-on, guard 409, reversal restore, dan append-only', async () => {
    const { owner, staff, ws, propA, tenant } = await setupWorkspaceWithStaff();
    const base = `/api/v1/workspaces/${ws.id}`;
    const catBase = `${base}/properties/${propA.id}/catalog-items`;

    // Buat item dengan pelacakan stok aktif (stok awal 10, ambang menipis 3)
    const item = (
      await send('post', catBase, owner.cookie, {
        name: 'Air Mineral 600ml',
        category: 'FOOD_AND_BEVERAGE',
        unitPrice: 5_000,
        costPrice: 3_000,
        unitLabel: 'botol',
        trackStock: true,
        stockQuantity: 10,
        lowStockThreshold: 3,
      }).expect(201)
    ).body.catalogItem;

    assert.equal(item.stockQuantity, 10);
    assert.equal(item.isLowStock, false);

    // Restock +5 botol oleh staff dengan opsi catat sebagai pengeluaran (5 x 3000 = 15000)
    const restockRes = (
      await send(
        'post',
        `${catBase}/${item.id}/stock`,
        staff.cookie,
        {
          movementType: 'RESTOCK',
          quantityDelta: 5,
          unitCost: 3_000,
          recordAsExpense: true,
          expenseMethod: 'CASH',
          vendor: 'Agen Aqua',
        },
        { 'Idempotency-Key': 'r2-stk-0001' },
      ).expect(201)
    ).body;

    assert.equal(restockRes.item.stockQuantity, 15);
    assert.equal(restockRes.expense.amount, 15_000);
    assert.equal(restockRes.expense.category, 'RESTOCK_INVENTORY');
    assert.equal(restockRes.movement.linkedExpenseId, restockRes.expense.id);

    // Jual 13 botol lewat Client Ledger Add-on -> stok turun ke 2 (isLowStock = true)
    const addonRes = (
      await send(
        'post',
        `${base}/tenants/${tenant.id}/charges/addon`,
        staff.cookie,
        {
          propertyId: propA.id,
          lineItems: [{ catalogItemId: item.id, qty: 13 }],
        },
        { 'Idempotency-Key': 'r2-sale-0001' },
      ).expect(201)
    ).body;

    const afterSale = (await send('get', catBase, owner.cookie).expect(200)).body
      .catalogItems[0];
    assert.equal(afterSale.stockQuantity, 2);
    assert.equal(afterSale.isLowStock, true);

    // Jual 5 botol lagi saat stok tinggal 2 -> ditolak 409 INSUFFICIENT_STOCK
    const failSale = await send(
      'post',
      `${base}/tenants/${tenant.id}/charges/addon`,
      staff.cookie,
      {
        propertyId: propA.id,
        lineItems: [{ catalogItemId: item.id, qty: 5 }],
      },
      { 'Idempotency-Key': 'r2-sale-0002' },
    ).expect(409);
    assert.equal(failSale.body.error.code, 'INSUFFICIENT_STOCK');

    // Reversal entry add-on oleh owner -> stok otomatis kembali jadi 15!
    await send(
      'post',
      `${base}/tenants/${tenant.id}/ledger/${addonRes.entry.id}/reverse`,
      owner.cookie,
      { reason: 'Salah input jumlah botol' },
      { 'Idempotency-Key': 'r2-rev-0001' },
    ).expect(201);

    const afterRev = (await send('get', catBase, owner.cookie).expect(200)).body
      .catalogItems[0];
    assert.equal(afterRev.stockQuantity, 15);

    // Staff ditolak 403 saat mencoba ADJUSTMENT/opname stok, Owner diizinkan
    await send(
      'post',
      `${catBase}/${item.id}/stock`,
      staff.cookie,
      { movementType: 'ADJUSTMENT', quantityDelta: -2, notes: 'Pecah' },
      { 'Idempotency-Key': 'r2-adj-staff' },
    ).expect(403);

    const adjOwner = (
      await send(
        'post',
        `${catBase}/${item.id}/stock`,
        owner.cookie,
        { movementType: 'ADJUSTMENT', quantityDelta: -2, notes: 'Opname rusak' },
        { 'Idempotency-Key': 'r2-adj-owner' },
      ).expect(201)
    ).body;
    assert.equal(adjOwner.item.stockQuantity, 13);

    // StockMovement strictly append-only
    const movements = (
      await send('get', `${catBase}/${item.id}/stock-movements`, owner.cookie).expect(200)
    ).body.movements;
    assert.equal(movements.length, 5); // initial + restock + sale + reversal + adjustment
    await assert.rejects(
      () => StockMovement.deleteOne({ _id: movements[0].id }),
      /append-only/,
    );
  });

  test('R2.3 & R2.4 Recurring Monthly Billing (idempotent) + Live Notifications & Property Isolation', async () => {
    const { owner, staff, ws, propA, propB, roomA, tenant } =
      await setupWorkspaceWithStaff();
    const base = `/api/v1/workspaces/${ws.id}`;
    const pBase = `${base}/properties`;

    // Buat paket bulanan Rp 1.500.000
    const monthlyPlan = (
      await send('post', `${pBase}/${propA.id}/rate-plans`, owner.cookie, {
        scope: 'PROPERTY',
        name: 'Bulanan Standar',
        billingUnit: 'MONTHLY',
        durationValue: 1,
        basePrice: 1_500_000,
        monthlyRule: 'CALENDAR_MONTH',
      }).expect(201)
    ).body.ratePlan;

    // Sewa aktif CHECKED_IN dengan autoRenew=true yang jatuh tempo besok (H+1)
    const now = Date.now();
    const checkInAt = new Date(now - 29 * 86_400_000);
    const checkOutAt = new Date(now + 1 * 86_400_000);

    const rental = (
      await send(
        'post',
        `${base}/rentals`,
        owner.cookie,
        {
          propertyId: propA.id,
          roomId: roomA.id,
          tenantId: tenant.id,
          ratePlanId: monthlyPlan.id,
          checkInAt: checkInAt.toISOString(),
          checkOutAt: checkOutAt.toISOString(),
          checkInImmediately: true,
          autoRenew: true,
        },
        { 'Idempotency-Key': 'r2-rent-0001' },
      ).expect(201)
    ).body.rental;

    assert.equal(rental.autoRenew, true);

    // Tambah item stok menipis di propB (tidak boleh terlihat oleh staff propA!)
    await send('post', `${pBase}/${propB.id}/catalog-items`, owner.cookie, {
      name: 'Sabun PropB',
      category: 'TOILETRIES',
      unitPrice: 10_000,
      trackStock: true,
      stockQuantity: 1,
      lowStockThreshold: 5,
    }).expect(201);

    // Cek notifikasi owner vs staff (isolasi properti)
    const ownerNotif = (
      await send('get', `${base}/notifications`, owner.cookie).expect(200)
    ).body;
    assert.equal(ownerNotif.counts.recurringDue, 1);
    assert.equal(ownerNotif.counts.overdueDebt, 1);
    assert.equal(ownerNotif.counts.lowStock, 1);
    assert.match(ownerNotif.items.overdueDebt[0].whatsappReminderText, /Debby/);
    assert.match(ownerNotif.items.overdueDebt[0].whatsappReminderText, /1\.500\.000/);

    const staffNotif = (
      await send('get', `${base}/notifications`, staff.cookie).expect(200)
    ).body;
    assert.equal(staffNotif.counts.recurringDue, 1);
    assert.equal(staffNotif.counts.lowStock, 0); // Sabun PropB terisolasi!

    // Staff ditolak 403 menjalankan recurring billing
    await send('post', `${base}/rentals/recurring/run`, staff.cookie, {
      leadDays: 3,
    }).expect(403);

    // Owner jalankan recurring billing -> berhasil extend in-place & tagih Rp 1.500.000
    const run1 = (
      await send('post', `${base}/rentals/recurring/run`, owner.cookie, {
        leadDays: 3,
      }).expect(200)
    ).body;
    assert.equal(run1.billedCount, 1);
    assert.equal(run1.skippedCount, 0);
    assert.equal(run1.billed[0].chargedAmount, 1_500_000);

    // Cek transaksi sewa sekarang punya 2 segmen & saldo tagihan Debby jadi Rp 3.000.000
    const updatedRental = (
      await send('get', `${base}/rentals/${rental.id}`, owner.cookie).expect(200)
    ).body.rental;
    assert.equal(updatedRental.segments.length, 2);
    assert.ok(new Date(updatedRental.checkOutAt).getTime() > checkOutAt.getTime());

    const ledger = (
      await send('get', `${base}/tenants/${tenant.id}/ledger`, owner.cookie).expect(200)
    ).body;
    assert.equal(ledger.tenant.balanceSummary.outstandingBalance, 3_000_000);

    // Jalankan kedua kali -> idempotent (0 tertagih ganda!)
    const run2 = (
      await send('post', `${base}/rentals/recurring/run`, owner.cookie, {
        leadDays: 3,
      }).expect(200)
    ).body;
    assert.equal(run2.processedCount, 0);
    assert.equal(run2.billedCount, 0);
  });
});
