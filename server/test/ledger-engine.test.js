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
import { Session } from '../dist/models/session.js';
import { Tenant } from '../dist/models/tenant.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_ledger_test';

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
  CatalogItem,
  Counter,
  Tenant,
  LedgerEntry,
  Payment,
  PaymentAllocation,
  ChargeAllocationState,
  DepositLedger,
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

async function setupWorkspaceAndProperty(owner) {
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

  return { ws, prop, tenant };
}

describe('Milestone 3 — Immutable Client Ledger, Hybrid FIFO, Overpayment & Deposits', () => {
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
      'catalogitems',
      'counters',
      'tenants',
      'ledgerentries',
      'payments',
      'paymentallocations',
      'chargeallocationstates',
      'depositledgers',
      'idempotencyrecords',
      'auditlogs',
    ]) {
      await mongoose.connection.collection(col).deleteMany({});
    }
  });

  after(disconnectDatabase);

  test('Auto-FIFO + Overpayment TIP vs CREDIT_BALANCE + Auto-Apply Credit Carryover + Line-Item Addons (Kasus Kos Himeka)', async () => {
    const owner = await login('owner@himeka.test', 'Himeka');
    const { ws, prop, tenant } = await setupWorkspaceAndProperty(owner);
    const tBase = `/api/v1/workspaces/${ws.id}/tenants/${tenant.id}`;
    const cBase = `/api/v1/workspaces/${ws.id}/properties/${prop.id}/catalog-items`;

    // Buat katalog jajanan persis DEB32
    const mie = (await send('post', cBase, owner.cookie, { name: 'Mie', category: 'FOOD_AND_BEVERAGE', unitPrice: 4000 }).expect(201)).body.catalogItem;
    const susu = (await send('post', cBase, owner.cookie, { name: 'Susu', category: 'FOOD_AND_BEVERAGE', unitPrice: 3500 }).expect(201)).body.catalogItem;
    const pringles = (await send('post', cBase, owner.cookie, { name: 'Pringles', category: 'FOOD_AND_BEVERAGE', unitPrice: 15000 }).expect(201)).body.catalogItem;
    const geprek = (await send('post', cBase, owner.cookie, { name: 'Geprek', category: 'FOOD_AND_BEVERAGE', unitPrice: 12000 }).expect(201)).body.catalogItem;

    // 1. Tagihan Rp 95.000 (simulasi DEB01)
    await send('post', `${tBase}/charges/adjustment`, owner.cookie, {
      propertyId: prop.id,
      entryType: 'FEE_CHARGE',
      category: 'ROOM_RENTAL',
      description: 'Sewa Kos DEB01',
      amount: 95000,
    }, { 'Idempotency-Key': 'chg-deb01' }).expect(201);

    // Bayar Rp 100.000 TANPA overpaymentHandling -> wajib ditolak 400 OVERPAYMENT_HANDLING_REQUIRED
    const errRes = await send('post', `${tBase}/payments`, owner.cookie, {
      propertyId: prop.id,
      amount: 100000,
      method: 'QRIS',
    }, { 'Idempotency-Key': 'pay-deb01-fail' }).expect(400);
    assert.equal(errRes.body.error.code, 'OVERPAYMENT_HANDLING_REQUIRED');
    assert.equal(errRes.body.error.details.overpaymentAmount, 5000);

    // Bayar Rp 100.000 dengan overpaymentHandling = 'TIP' (Lebih Bayar Disengaja)
    const payTip = await send('post', `${tBase}/payments`, owner.cookie, {
      propertyId: prop.id,
      amount: 100000,
      method: 'QRIS',
      overpaymentHandling: 'TIP',
    }, { 'Idempotency-Key': 'pay-deb01-tip' }).expect(201);

    assert.equal(payTip.body.payment.overpaymentHandling, 'TIP');
    assert.equal(payTip.body.payment.overpaymentAmount, 5000);
    assert.equal(payTip.body.tenant.balanceSummary.outstandingBalance, 0);
    assert.equal(payTip.body.tenant.balanceSummary.creditBalance, 0);
    assert.equal(payTip.body.tenant.balanceSummary.totalTips, 5000);
    assert.equal(payTip.body.tenant.balanceSummary.accountStatus, 'SETTLED');

    // 2. Kasus DEB10-DEB12: 3 tagihan total Rp 319.000, dibayar rapel Rp 400.000 -> Credit Balance Rp 81.000
    await send('post', `${tBase}/charges/adjustment`, owner.cookie, {
      propertyId: prop.id,
      entryType: 'FEE_CHARGE',
      description: 'Tagihan 1',
      amount: 113000,
    }, { 'Idempotency-Key': 'chg-deb10' }).expect(201);

    await send('post', `${tBase}/charges/adjustment`, owner.cookie, {
      propertyId: prop.id,
      entryType: 'FEE_CHARGE',
      description: 'Tagihan 2',
      amount: 95000,
    }, { 'Idempotency-Key': 'chg-deb11' }).expect(201);

    await send('post', `${tBase}/charges/adjustment`, owner.cookie, {
      propertyId: prop.id,
      entryType: 'FEE_CHARGE',
      description: 'Tagihan 3',
      amount: 111000,
    }, { 'Idempotency-Key': 'chg-deb12' }).expect(201);

    const payCredit = await send('post', `${tBase}/payments`, owner.cookie, {
      propertyId: prop.id,
      amount: 400000,
      method: 'QRIS',
      overpaymentHandling: 'CREDIT_BALANCE',
    }, { 'Idempotency-Key': 'pay-rapel-400k' }).expect(201);

    assert.equal(payCredit.body.allocations.length, 3);
    assert.equal(payCredit.body.tenant.balanceSummary.creditBalance, 81000);
    assert.equal(payCredit.body.tenant.balanceSummary.outstandingBalance, 0);
    assert.equal(payCredit.body.tenant.balanceSummary.accountStatus, 'CREDIT_BALANCE');

    // 3. Tagihan berikutnya Rp 95.000 (DEB13) otomatis terpotong Credit Balance Rp 81.000 -> sisa Rp 14.000 (PARTIAL)
    await send('post', `${tBase}/charges/adjustment`, owner.cookie, {
      propertyId: prop.id,
      entryType: 'FEE_CHARGE',
      description: 'Sewa DEB13',
      amount: 95000,
    }, { 'Idempotency-Key': 'chg-deb13' }).expect(201);

    const ledgerMid = await send('get', `${tBase}/ledger`, owner.cookie).expect(200);
    assert.equal(ledgerMid.body.tenant.balanceSummary.outstandingBalance, 14000);
    assert.equal(ledgerMid.body.tenant.balanceSummary.creditBalance, 0);
    assert.equal(ledgerMid.body.openCharges.length, 1);
    assert.equal(ledgerMid.body.openCharges[0].paidAmount, 81000);
    assert.equal(ledgerMid.body.openCharges[0].remainingAmount, 14000);
    assert.equal(ledgerMid.body.openCharges[0].status, 'PARTIAL');

    // 4. Add-on jajanan DEB32: Mie*2 + Susu*2 + Pringles*1 + Geprek*1 = Rp 42.000
    const addonRes = await send('post', `${tBase}/charges/addon`, owner.cookie, {
      propertyId: prop.id,
      lineItems: [
        { catalogItemId: mie.id, qty: 2 },
        { catalogItemId: susu.id, qty: 2 },
        { catalogItemId: pringles.id, qty: 1 },
        { catalogItemId: geprek.id, qty: 1 },
      ],
    }, { 'Idempotency-Key': 'addon-deb32' }).expect(201);

    assert.equal(addonRes.body.entry.amount, 42000);
    assert.equal(addonRes.body.entry.lineItems.length, 4);
    assert.equal(addonRes.body.tenant.balanceSummary.outstandingBalance, 56000);

    // Kwitansi & Statement
    const receiptRes = await send(
      'get',
      `/api/v1/workspaces/${ws.id}/payments/${payCredit.body.payment.id}/receipt`,
      owner.cookie,
    ).expect(200);
    assert.equal(receiptRes.body.allocations.length, 3);

    const stmtRes = await send('get', `${tBase}/statement`, owner.cookie).expect(200);
    assert.match(stmtRes.body.whatsappSummary, /Debby/);
    assert.match(stmtRes.body.whatsappSummary, /56\.000/);
  });

  test('Manual Override, Void/Reversal, Immutability Pre-Hooks & RBAC Staff', async () => {
    const owner = await login('owner@himeka.test', 'Himeka');
    const staff = await login('staff@himeka.test', 'Kasir');
    const { ws, prop, tenant } = await setupWorkspaceAndProperty(owner);
    const tBase = `/api/v1/workspaces/${ws.id}/tenants/${tenant.id}`;

    // Undang staff
    const inv = await send('post', `/api/v1/workspaces/${ws.id}/invitations`, owner.cookie, {
      email: staff.email,
      role: 'staff',
    }).expect(201);
    await send('post', '/api/v1/invitations/accept', staff.cookie, {
      token: inv.body.link.split('#token=')[1],
    }).expect(200);

    // Buat 2 tagihan custom via addon
    const c1 = (await send('post', `${tBase}/charges/addon`, staff.cookie, {
      propertyId: prop.id,
      lineItems: [{ customName: 'Tagihan Lama', unitPrice: 50000, qty: 1 }],
    }, { 'Idempotency-Key': 'c1-manual' }).expect(201)).body.entry;

    const c2 = (await send('post', `${tBase}/charges/addon`, staff.cookie, {
      propertyId: prop.id,
      lineItems: [{ customName: 'Tagihan Baru', unitPrice: 30000, qty: 1 }],
    }, { 'Idempotency-Key': 'c2-manual' }).expect(201)).body.entry;

    // Staff bayar dengan MANUAL override memilih c2 dulu (bukan c1)
    const payRes = await send('post', `${tBase}/payments`, staff.cookie, {
      propertyId: prop.id,
      amount: 35000,
      method: 'CASH',
      allocationMode: 'MANUAL',
      manualAllocations: [{ targetLedgerEntryId: c2.id, amount: 30000 }],
      overpaymentHandling: 'TIP',
    }, { 'Idempotency-Key': 'pay-manual-1' }).expect(201);

    assert.equal(payRes.body.tenant.balanceSummary.outstandingBalance, 50000);
    assert.equal(payRes.body.tenant.balanceSummary.totalTips, 5000);

    // Staff TIDAK boleh reverse / discount / refund (403)
    await send('post', `${tBase}/ledger/${payRes.body.payment.ledgerEntryId}/reverse`, staff.cookie, {
      reason: 'Coba void ilegal',
    }).expect(403);

    // Owner melakukan reversal payment (otomatis reverse tip Rp 5.000 & kembalikan tagihan c2 ke UNPAID)
    const revRes = await send(
      'post',
      `${tBase}/ledger/${payRes.body.payment.ledgerEntryId}/reverse`,
      owner.cookie,
      { reason: 'Salah nominal input kasir' },
    ).expect(201);

    assert.equal(revRes.body.reversalEntries.length, 2); // payment + tip
    assert.equal(revRes.body.tenant.balanceSummary.outstandingBalance, 80000);
    assert.equal(revRes.body.tenant.balanceSummary.totalPayments, 0);
    assert.equal(revRes.body.tenant.balanceSummary.totalTips, 0);

    // Reversal kedua pada entry sama ditolak 409
    await send(
      'post',
      `${tBase}/ledger/${payRes.body.payment.ledgerEntryId}/reverse`,
      owner.cookie,
      { reason: 'Double reverse' },
    ).expect(409);

    // Verifikasi semua koleksi finansial benar-benar append-only
    await assert.rejects(() => LedgerEntry.updateOne({ _id: c1.id }, { $set: { amount: 1 } }), /append-only/);
    await assert.rejects(() => LedgerEntry.deleteOne({ _id: c1.id }), /append-only/);
    await assert.rejects(() => Payment.deleteOne({ _id: payRes.body.payment.id }), /append-only/);
    await assert.rejects(() => PaymentAllocation.deleteMany({}), /append-only/);
  });

  test('Security Deposit lifecycle (Collect -> Apply to Ledger -> Refund) & Parallel Concurrency Lock', async () => {
    const owner = await login('owner@himeka.test', 'Himeka');
    const { ws, prop, tenant } = await setupWorkspaceAndProperty(owner);
    const tBase = `/api/v1/workspaces/${ws.id}/tenants/${tenant.id}`;

    // Collect deposit Rp 500.000 (tidak mengubah outstandingBalance)
    const depCollect = await send('post', `${tBase}/deposits/collect`, owner.cookie, {
      propertyId: prop.id,
      amount: 500000,
      method: 'BANK_TRANSFER',
    }, { 'Idempotency-Key': 'dep-collect-1' }).expect(201);
    assert.equal(depCollect.body.tenant.balanceSummary.depositHeld, 500000);
    assert.equal(depCollect.body.tenant.balanceSummary.outstandingBalance, 0);

    // 5 transaksi belanja paralel bersamaan -> Tenant Lock harus mengeksekusi secara deterministik!
    const parallelPromises = Array.from({ length: 5 }, (_, idx) =>
      send('post', `${tBase}/charges/addon`, owner.cookie, {
        propertyId: prop.id,
        lineItems: [{ customName: `Snack ${idx + 1}`, unitPrice: 20000, qty: 1 }],
      }, { 'Idempotency-Key': `par-addon-${idx + 1}` }),
    );
    const responses = await Promise.all(parallelPromises);
    for (const r of responses) {
      assert.equal(r.status, 201);
    }

    const afterParallel = await send('get', `${tBase}/ledger`, owner.cookie).expect(200);
    assert.equal(afterParallel.body.entries.length, 5);
    assert.deepEqual(
      afterParallel.body.entries.map((e) => e.sequenceNo),
      [1, 2, 3, 4, 5],
    );
    assert.equal(afterParallel.body.tenant.balanceSummary.outstandingBalance, 100000);

    // Apply Rp 100.000 dari deposit untuk melunasi seluruh tunggakan
    const depApply = await send('post', `${tBase}/deposits/apply`, owner.cookie, {
      propertyId: prop.id,
      amount: 100000,
      notes: 'Potong tagihan snack saat keluar',
    }, { 'Idempotency-Key': 'dep-apply-1' }).expect(201);

    assert.equal(depApply.body.tenant.balanceSummary.depositHeld, 400000);
    assert.equal(depApply.body.tenant.balanceSummary.outstandingBalance, 0);
    assert.equal(depApply.body.tenant.balanceSummary.accountStatus, 'SETTLED');

    // Refund sisa Rp 400.000
    const depRefund = await send('post', `${tBase}/deposits/refund`, owner.cookie, {
      propertyId: prop.id,
      amount: 400000,
      method: 'BANK_TRANSFER',
    }, { 'Idempotency-Key': 'dep-refund-1' }).expect(201);
    assert.equal(depRefund.body.tenant.balanceSummary.depositHeld, 0);

    // Refund lagi saat saldo deposit 0 ditolak 400
    await send('post', `${tBase}/deposits/refund`, owner.cookie, {
      propertyId: prop.id,
      amount: 1000,
    }, { 'Idempotency-Key': 'dep-refund-fail' }).expect(400);

    // DepositLedger juga strictly append-only
    await assert.rejects(() => DepositLedger.deleteMany({}), /append-only/);
  });
});
