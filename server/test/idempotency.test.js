import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import express from 'express';
import mongoose from 'mongoose';
import pino from 'pino';
import request from 'supertest';

import { connectDatabase, disconnectDatabase } from '../dist/db/mongoose.js';
import { errorHandler } from '../dist/middleware/errors.js';
import { idempotency } from '../dist/middleware/idempotency.js';
import { IdempotencyRecord } from '../dist/models/idempotency-record.js';

const uri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://127.0.0.1:27017/bizzlab_tenant_idem_test';

const logger = pino({ level: 'silent' });

describe('Milestone 1 — Idempotency-Key Middleware', () => {
  const workspaceId = new mongoose.Types.ObjectId().toString();
  let executionCount = 0;

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.log = logger;
    req.workspace = { id: workspaceId, role: 'staff', assignedPropertyIds: null };
    next();
  });
  app.post('/pay', idempotency({ required: true }), (req, res) => {
    executionCount += 1;
    res.status(201).json({ count: executionCount, amount: req.body.amount });
  });
  app.use(errorHandler);

  before(async () => {
    await connectDatabase({ MONGODB_URI: uri, NODE_ENV: 'test' }, logger);
    assert.match(mongoose.connection.name, /_test$/);
    await mongoose.connection.dropDatabase();
    await IdempotencyRecord.createIndexes();
  });

  beforeEach(async () => {
    executionCount = 0;
    await IdempotencyRecord.deleteMany({});
  });

  after(disconnectDatabase);

  test('wajib menyertakan Idempotency-Key dan replay respons yang sama tanpa eksekusi ganda', async () => {
    await request(app).post('/pay').send({ amount: 100000 }).expect(400);

    const key = 'pay-20261224-001';
    const first = await request(app)
      .post('/pay')
      .set('Idempotency-Key', key)
      .send({ amount: 100000 })
      .expect(201);

    assert.equal(first.body.count, 1);
    assert.equal(first.headers['idempotency-replayed'], undefined);

    // Retry dengan key & payload sama -> replay respons, handler TIDAK dijalankan ulang
    const second = await request(app)
      .post('/pay')
      .set('Idempotency-Key', key)
      .send({ amount: 100000 })
      .expect(201);

    assert.equal(second.body.count, 1);
    assert.equal(second.headers['idempotency-replayed'], 'true');
    assert.equal(executionCount, 1);

    // Key sama dengan payload berbeda -> 409 IDEMPOTENCY_KEY_CONFLICT
    const conflict = await request(app)
      .post('/pay')
      .set('Idempotency-Key', key)
      .send({ amount: 200000 })
      .expect(409);

    assert.equal(conflict.body.error.code, 'IDEMPOTENCY_KEY_CONFLICT');
  });
});
