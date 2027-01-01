import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

import ExcelJS from 'exceljs';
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
  'mongodb://127.0.0.1:27017/bizzlab_tenant_docs_test';
const storageDir = path.join(
  tmpdir(),
  `blt-proof-test-${Date.now()}-${Math.random().toString(16).slice(2)}`,
);

const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  PRIVATE_STORAGE_DIR: storageDir,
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
const TINY_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'ascii');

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

const getBuffer = (urlPath, cookie) =>
  request(app)
    .get(urlPath)
    .set('Cookie', cookie ?? '')
    .buffer(true)
    .parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

async function login(email, name) {
  const password = 'kata-sandi-super-aman-1';
  await send('post', '/api/v1/auth/register', '', { name, email, password }).expect(202);
  await User.updateOne(
    { email: email.toLowerCase() },
    { $set: { emailVerifiedAt: new Date(), plan: 'pro' } },
  );
  const res = await send('post', '/api/v1/auth/login', '', { email, password }).expect(200);
  return {
    id: res.body.user.id,
    cookie: res.headers['set-cookie'].map((c) => c.split(';')[0]).join('; '),
  };
}

async function seedBasicWorkspace(cookie) {
  const wsRes = await send('post', '/api/v1/workspaces', cookie, {
    name: 'Kos Himeka Docs Test',
  }).expect(201);
  const wsId = wsRes.body.workspace.id;

  const propRes = await send('post', `/api/v1/workspaces/${wsId}/properties`, cookie, {
    name: 'Kos Himeka 1',
    code: 'HMK1',
  }).expect(201);
  const propertyId = propRes.body.property.id;

  const roomRes = await send(
    'post',
    `/api/v1/workspaces/${wsId}/properties/${propertyId}/rooms`,
    cookie,
    { roomCode: 'K001', name: 'Kamar 001' },
  ).expect(201);
  const roomId = roomRes.body.room.id;

  const soloRes = await send(
    'post',
    `/api/v1/workspaces/${wsId}/properties/${propertyId}/rate-plans`,
    cookie,
    {
      name: 'Solo',
      billingUnit: 'DAILY',
      durationValue: 1,
      basePrice: 95000,
      dailyRule: 'ROLLING_24H',
    },
  ).expect(201);

  const sleepoverRes = await send(
    'post',
    `/api/v1/workspaces/${wsId}/properties/${propertyId}/rate-plans`,
    cookie,
    {
      name: 'Sleepover',
      billingUnit: 'DAILY',
      durationValue: 1,
      basePrice: 80000,
      dailyRule: 'ROLLING_24H',
    },
  ).expect(201);

  const tenantRes = await send('post', `/api/v1/workspaces/${wsId}/tenants`, cookie, {
    displayName: 'Debby',
    phone: '089519881268',
  }).expect(201);

  return {
    wsId,
    propertyId,
    roomId,
    soloId: soloRes.body.ratePlan.id,
    sleepoverId: sleepoverRes.body.ratePlan.id,
    tenantId: tenantRes.body.tenant.id,
  };
}

describe('Excel Import/Export, PDF Invoices & Optional Transfer Proof', () => {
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

  test('Optional transfer proof upload (Payment & Expense) with encryption, magic-byte validation, and tenant isolation', async () => {
    const owner = await login('owner-proof@test.id', 'Owner Proof');
    const other = await login('other-ws@test.id', 'Other Owner');
    const { wsId, propertyId, roomId, soloId, tenantId } = await seedBasicWorkspace(
      owner.cookie,
    );

    await send(
      'post',
      `/api/v1/workspaces/${wsId}/rentals`,
      owner.cookie,
      {
        propertyId,
        roomId,
        tenantId,
        ratePlanId: soloId,
        checkInAt: '2026-12-01T18:00:00+07:00',
        checkOutAt: '2026-12-02T18:00:00+07:00',
        checkInImmediately: true,
      },
      { 'Idempotency-Key': 'proof-r1' },
    ).expect(201);

    // 1. Payment WITHOUT proof succeeds (strictly optional)
    const payNoProof = await send(
      'post',
      `/api/v1/workspaces/${wsId}/tenants/${tenantId}/payments`,
      owner.cookie,
      {
        propertyId,
        amount: 50000,
        method: 'QRIS',
        allocationMode: 'AUTO_FIFO',
      },
      { 'Idempotency-Key': 'proof-p1' },
    ).expect(201);
    assert.equal(payNoProof.body.payment.hasProof, false);

    // 2. Payment WITH forged file rejected (400)
    const payBadProof = await send(
      'post',
      `/api/v1/workspaces/${wsId}/tenants/${tenantId}/payments`,
      owner.cookie,
      {
        propertyId,
        amount: 45000,
        method: 'QRIS',
        allocationMode: 'AUTO_FIFO',
        proofFileBase64: Buffer.from('not-an-image-script').toString('base64'),
      },
      { 'Idempotency-Key': 'proof-p-bad' },
    ).expect(400);
    assert.equal(payBadProof.body.error.code, 'INVALID_FILE_TYPE');

    // 3. Payment WITH valid PNG proof succeeds & decrypts identically
    const payWithProof = await send(
      'post',
      `/api/v1/workspaces/${wsId}/tenants/${tenantId}/payments`,
      owner.cookie,
      {
        propertyId,
        amount: 45000,
        method: 'BANK_TRANSFER',
        allocationMode: 'AUTO_FIFO',
        proofFileBase64: `data:image/png;base64,${TINY_PNG.toString('base64')}`,
      },
      { 'Idempotency-Key': 'proof-p2' },
    ).expect(201);
    assert.equal(payWithProof.body.payment.hasProof, true);

    const proofRes = await getBuffer(
      `/api/v1/workspaces/${wsId}/payments/${payWithProof.body.payment.id}/proof`,
      owner.cookie,
    ).expect(200);
    assert.equal(proofRes.headers['content-type'], 'image/png');
    assert.equal(proofRes.headers['x-content-type-options'], 'nosniff');
    assert.deepEqual(proofRes.body, TINY_PNG);

    // 4. Cross-workspace isolation blocks other user
    await getBuffer(
      `/api/v1/workspaces/${wsId}/payments/${payWithProof.body.payment.id}/proof`,
      other.cookie,
    ).expect(404);

    // 5. Expense WITH optional PDF proof succeeds & decrypts
    const expRes = await send(
      'post',
      `/api/v1/workspaces/${wsId}/expenses`,
      owner.cookie,
      {
        propertyId,
        category: 'UTILITIES',
        description: 'Token Listrik PLN',
        amount: 100000,
        method: 'QRIS',
        proofFileBase64: `data:application/pdf;base64,${TINY_PDF.toString('base64')}`,
      },
      { 'Idempotency-Key': 'proof-e1' },
    ).expect(201);
    assert.equal(expRes.body.expense.hasProof, true);

    const expProofRes = await getBuffer(
      `/api/v1/workspaces/${wsId}/expenses/${expRes.body.expense.id}/proof`,
      owner.cookie,
    ).expect(200);
    assert.equal(expProofRes.headers['content-type'], 'application/pdf');
    assert.deepEqual(expProofRes.body, TINY_PDF);
  });

  test('Export Excel (.xlsx), PDF Invoices (Rental, Receipt, Statement) & Excel Import Preview/Commit', async () => {
    const owner = await login('owner-xlsx@test.id', 'Owner Excel');
    const { wsId, propertyId, roomId, tenantId } = await seedBasicWorkspace(
      owner.cookie,
    );

    // 1. Download Import Template (.xlsx) and feed it directly into Import Preview & Commit
    const tplRes = await getBuffer(
      `/api/v1/workspaces/${wsId}/reports/import-template?type=transactions`,
      owner.cookie,
    ).expect(200);
    assert.equal(tplRes.body[0], 0x50);
    assert.equal(tplRes.body[1], 0x4b);

    // Reject forged non-xlsx upload
    const badImport = await send(
      'post',
      `/api/v1/workspaces/${wsId}/imports/excel/preview`,
      owner.cookie,
      {
        propertyId,
        defaultRoomId: roomId,
        mode: 'AUTO',
        overpaymentHandling: 'TIP',
        fileBase64: Buffer.from('not-a-valid-xlsx-file-contents').toString('base64'),
      },
    ).expect(400);
    assert.equal(badImport.body.error.code, 'INVALID_EXCEL_FILE');

    // Preview template .xlsx
    const base64Tpl = tplRes.body.toString('base64');
    const prevRes = await send(
      'post',
      `/api/v1/workspaces/${wsId}/imports/excel/preview`,
      owner.cookie,
      {
        propertyId,
        defaultRoomId: roomId,
        mode: 'AUTO',
        overpaymentHandling: 'TIP',
        fileBase64: base64Tpl,
        filename: 'template.xlsx',
      },
    ).expect(200);
    assert.equal(prevRes.body.detectedMode, 'TRANSACTIONS');
    assert.equal(prevRes.body.validCount, 2);
    assert.equal(prevRes.body.errorCount, 0);
    assert.equal(prevRes.body.summary.totalRoomRental, 175000);
    assert.equal(prevRes.body.summary.totalAddons, 25000);
    assert.equal(prevRes.body.summary.totalPayments, 120000);

    // Commit template .xlsx
    const commitRes = await send(
      'post',
      `/api/v1/workspaces/${wsId}/imports/excel/commit`,
      owner.cookie,
      {
        propertyId,
        defaultRoomId: roomId,
        mode: 'AUTO',
        overpaymentHandling: 'TIP',
        fileBase64: base64Tpl,
        filename: 'template.xlsx',
      },
      { 'Idempotency-Key': 'imp-commit-1' },
    ).expect(201);
    assert.equal(commitRes.body.createdRentals, 2);
    assert.equal(commitRes.body.createdAddons, 1);
    assert.equal(commitRes.body.createdPayments, 1);
    assert.equal(commitRes.body.skippedCount, 0);

    // Check Tenant balance reconciled accurately: 95k + 25k - 120k + 80k = 80k
    const ledgerRes = await send(
      'get',
      `/api/v1/workspaces/${wsId}/tenants/${tenantId}/ledger`,
      owner.cookie,
    ).expect(200);
    assert.equal(ledgerRes.body.tenant.balanceSummary.outstandingBalance, 80000);

    // 2. Export Workspace Excel (5 sheets) & verify structure
    const xlsxRes = await getBuffer(
      `/api/v1/workspaces/${wsId}/reports/export-excel?dataset=all&from=2027-01-01T00:00:00Z&to=2027-01-31T23:59:59Z`,
      owner.cookie,
    ).expect(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.body);
    assert.equal(wb.worksheets.length, 5);
    assert.deepEqual(
      wb.worksheets.map((s) => s.name),
      ['Ringkasan P&L', 'Arus Kas', 'Transaksi Sewa', 'Pengeluaran', 'Piutang Penghuni'],
    );

    // 3. Export Tenant Client Ledger Excel
    const tenantXlsx = await getBuffer(
      `/api/v1/workspaces/${wsId}/tenants/${tenantId}/export-excel`,
      owner.cookie,
    ).expect(200);
    assert.equal(tenantXlsx.body[0], 0x50);
    assert.equal(tenantXlsx.body[1], 0x4b);

    // 4. Export Rental Invoice PDF, Payment Receipt PDF & Tenant Statement PDF
    const rentals = await RentalTransaction.find({ workspaceId: wsId }).lean();
    const payments = await Payment.find({ workspaceId: wsId }).lean();
    assert.ok(rentals.length >= 1);
    assert.ok(payments.length >= 1);

    for (const url of [
      `/api/v1/workspaces/${wsId}/rentals/${rentals[0]._id}/invoice.pdf`,
      `/api/v1/workspaces/${wsId}/payments/${payments[0]._id}/receipt.pdf`,
      `/api/v1/workspaces/${wsId}/tenants/${tenantId}/statement.pdf`,
    ]) {
      const pdfRes = await getBuffer(url, owner.cookie).expect(200);
      assert.equal(pdfRes.headers['content-type'], 'application/pdf');
      assert.equal(pdfRes.body.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.ok(pdfRes.body.length > 500);
    }

    // AuditLog recorded import
    const importLog = await AuditLog.findOne({
      workspaceId: wsId,
      action: 'import.excel_committed',
    });
    assert.ok(importLog);
  });
});
