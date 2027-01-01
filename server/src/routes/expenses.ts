import express, { Router } from 'express';

import type { AppEnv } from '../config/env.js';
import { idempotency } from '../middleware/idempotency.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/workspace.js';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  type ExpenseCategory,
  type ExpenseStatus,
} from '../models/expense.js';
import {
  createExpenseBody,
  voidExpenseBody,
  type CreateExpenseBody,
  type VoidExpenseBody,
} from '../schemas/release2.js';
import {
  createExpense,
  getExpenseAndCashFlowSummary,
  getExpenseProof,
  listExpenses,
  voidExpense,
} from '../services/expenses.js';
import { assertWorkspaceFeature } from '../services/plan-enforcement.js';
import { createProofStorageService } from '../services/proof-storage.js';

function parseOptionalDate(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function expenseRouter({ env }: { env: AppEnv }) {
  const router = Router();
  const proofStorage = createProofStorageService(env);
  const proofUploadJson = express.json({ limit: '8mb' });

  router.get('/summary', async (req, res) => {
    const propertyId =
      typeof req.query.propertyId === 'string' && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;
    const summary = await getExpenseAndCashFlowSummary(req.workspace!, {
      propertyId,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
    });
    res.json(summary);
  });

  router.get('/', async (req, res) => {
    const propertyId =
      typeof req.query.propertyId === 'string' && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;
    const rawCat =
      typeof req.query.category === 'string' ? req.query.category : undefined;
    const category =
      rawCat && (EXPENSE_CATEGORIES as readonly string[]).includes(rawCat)
        ? (rawCat as ExpenseCategory)
        : undefined;
    const rawStatus =
      typeof req.query.status === 'string' ? req.query.status : undefined;
    const status =
      rawStatus && (EXPENSE_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as ExpenseStatus)
        : undefined;
    const rawLimit = Number(req.query.limit ?? 150);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 150;

    const expenses = await listExpenses(req.workspace!, {
      propertyId,
      category,
      status,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
      limit,
    });
    res.json({ expenses });
  });

  router.post(
    '/',
    proofUploadJson,
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: createExpenseBody }),
    async (req, res) => {
      const body = req.validated?.body as CreateExpenseBody;
      if (body.proofFileBase64) {
        await assertWorkspaceFeature(req.workspace!.id, 'proof_upload');
      }
      const expense = await createExpense({
        workspace: req.workspace!,
        actorId: req.user!.id,
        body,
        proofStorage,
      });
      res.status(201).json({ expense });
    },
  );

  router.get('/:expenseId/proof', async (req, res) => {
    const { buffer, mimeType, filename } = await getExpenseProof({
      workspace: req.workspace!,
      expenseId: String(req.params.expenseId),
      proofStorage,
    });
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${filename}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  });

  router.post(
    '/:expenseId/void',
    requireRole('owner', 'admin'),
    validate({ body: voidExpenseBody }),
    async (req, res) => {
      const expense = await voidExpense({
        workspace: req.workspace!,
        expenseId: String(req.params.expenseId),
        actorId: req.user!.id,
        body: req.validated?.body as VoidExpenseBody,
      });
      res.json({ expense });
    },
  );

  return router;
}
