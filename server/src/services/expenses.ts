import mongoose, { type ClientSession, type Types } from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_METHODS,
  Expense,
  type ExpenseCategory,
  type ExpenseDocument,
  type ExpenseFields,
  type ExpenseMethod,
  type ExpenseStatus,
} from '../models/expense.js';
import { LedgerEntry } from '../models/ledger-entry.js';
import { Payment } from '../models/payment.js';
import type { CreateExpenseBody, VoidExpenseBody } from '../schemas/release2.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';
import { nextDocumentCode } from './counter.js';
import { assertPropertyInWorkspace } from './ledger-engine.js';
import type { createProofStorageService } from './proof-storage.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

export function toPublicExpense(
  doc: (ExpenseFields & { _id: Types.ObjectId }) | ExpenseDocument,
) {
  return {
    id: doc._id.toString(),
    workspaceId: doc.workspaceId.toString(),
    propertyId: doc.propertyId.toString(),
    expenseCode: doc.expenseCode,
    category: doc.category,
    description: doc.description,
    amount: doc.amount,
    method: doc.method,
    expenseDate: doc.expenseDate,
    vendor: doc.vendor,
    notes: doc.notes,
    hasProof: Boolean(doc.proofFileKey),
    proofMime: doc.proofMime ?? null,
    status: doc.status,
    voidedAt: doc.voidedAt ?? null,
    voidReason: doc.voidReason,
    voidedBy: doc.voidedBy ? doc.voidedBy.toString() : null,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export interface CreateExpenseInSessionInput {
  workspaceId: string;
  propertyId: Types.ObjectId;
  actorId: string;
  expenseId?: Types.ObjectId;
  category: ExpenseCategory;
  description: string;
  amount: number;
  method: ExpenseMethod;
  expenseDate: Date;
  vendor?: string;
  notes?: string;
  proofFileKey?: string | null;
  proofMime?: string | null;
  session: ClientSession;
}

export async function createExpenseInSession(
  input: CreateExpenseInSessionInput,
): Promise<ExpenseDocument> {
  const {
    workspaceId,
    propertyId,
    actorId,
    expenseId,
    category,
    description,
    amount,
    method,
    expenseDate,
    vendor = '',
    notes = '',
    proofFileKey = null,
    proofMime = null,
    session,
  } = input;

  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new AppError(
      400,
      'INVALID_AMOUNT',
      'Nominal pengeluaran harus bilangan bulat positif',
    );
  }

  const expenseCode = await nextDocumentCode(
    workspaceId,
    'EXP',
    expenseDate,
    session,
  );

  const [created] = await Expense.create(
    [
      {
        ...(expenseId ? { _id: expenseId } : {}),
        workspaceId,
        propertyId,
        expenseCode,
        category,
        description,
        amount,
        method,
        expenseDate,
        vendor,
        notes,
        proofFileKey,
        proofMime,
        status: 'RECORDED',
        voidedAt: null,
        voidReason: '',
        voidedBy: null,
        createdBy: new mongoose.Types.ObjectId(actorId),
      },
    ],
    { session },
  );

  await recordAudit(
    {
      workspaceId,
      actorId,
      action: 'expense.created',
      entityType: 'expense',
      entityId: created._id,
      changes: {
        expenseCode: { before: null, after: expenseCode },
        category: { before: null, after: category },
        amount: { before: null, after: amount },
        method: { before: null, after: method },
      },
      metadata: {
        propertyId: propertyId.toString(),
        vendor,
      },
    },
    session,
  );

  return created;
}

export async function createExpense(input: {
  workspace: WorkspaceContext;
  actorId: string;
  body: CreateExpenseBody;
  proofStorage?: ReturnType<typeof createProofStorageService>;
}) {
  const { workspace, actorId, body, proofStorage } = input;
  let created: ExpenseDocument | null = null;
  const expenseId = new mongoose.Types.ObjectId();
  let savedProof: { fileKey: string; mimeType: string } | null = null;

  if (body.proofFileBase64) {
    if (!proofStorage) {
      throw new AppError(
        500,
        'PROOF_STORAGE_UNAVAILABLE',
        'Penyimpanan bukti nota belum terkonfigurasi',
      );
    }
    savedProof = await proofStorage.saveProof({
      workspaceId: workspace.id,
      kind: 'expense_proof',
      entityId: expenseId.toString(),
      base64: body.proofFileBase64,
    });
  }

  try {
    await mongoose.connection.transaction(async (session) => {
      const propertyId = await assertPropertyInWorkspace(
        workspace,
        body.propertyId,
        session,
      );
      const expenseDate = body.expenseDate ? new Date(body.expenseDate) : new Date();

      created = await createExpenseInSession({
        workspaceId: workspace.id,
        propertyId,
        actorId,
        expenseId,
        category: body.category,
        description: body.description,
        amount: body.amount,
        method: body.method,
        expenseDate,
        vendor: body.vendor ?? '',
        notes: body.notes ?? '',
        proofFileKey: savedProof?.fileKey ?? null,
        proofMime: savedProof?.mimeType ?? null,
        session,
      });
    });
  } catch (err) {
    if (savedProof && proofStorage) {
      await proofStorage.cleanupProof(savedProof.fileKey);
    }
    throw err;
  }

  return toPublicExpense(created!);
}

export async function getExpenseProof(input: {
  workspace: WorkspaceContext;
  expenseId: string;
  proofStorage: ReturnType<typeof createProofStorageService>;
}) {
  const { workspace, expenseId, proofStorage } = input;
  if (!OBJECT_ID_RE.test(expenseId)) throw notFound();
  const expense = await Expense.findOne({
    _id: expenseId,
    workspaceId: workspace.id,
  }).lean();
  if (!expense) throw notFound();
  assertPropertyAccess(workspace, expense.propertyId.toString());

  return proofStorage.readProof({
    workspaceId: workspace.id,
    kind: 'expense_proof',
    entityId: expense._id.toString(),
    fileKey: expense.proofFileKey,
    mimeType: expense.proofMime,
    codePrefix: expense.expenseCode,
  });
}

export async function voidExpense(input: {
  workspace: WorkspaceContext;
  expenseId: string;
  actorId: string;
  body: VoidExpenseBody;
}) {
  const { workspace, expenseId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(expenseId)) throw notFound();

  if (workspace.role !== 'owner' && workspace.role !== 'admin') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Pembatalan (void) pengeluaran hanya diizinkan untuk Owner atau Admin',
    );
  }

  let updated: ExpenseDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await Expense.findOne({
      _id: expenseId,
      workspaceId: workspace.id,
    }).session(session);
    if (!doc) throw notFound();
    assertPropertyAccess(workspace, doc.propertyId.toString());

    if (doc.status === 'VOIDED') {
      throw new AppError(
        409,
        'ALREADY_VOIDED',
        'Pengeluaran ini sudah pernah dibatalkan (void)',
      );
    }

    doc.status = 'VOIDED';
    doc.voidedAt = new Date();
    doc.voidReason = body.reason;
    doc.voidedBy = new mongoose.Types.ObjectId(actorId);
    await doc.save({ session });
    updated = doc;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'expense.voided',
        entityType: 'expense',
        entityId: doc._id,
        changes: {
          status: { before: 'RECORDED', after: 'VOIDED' },
          amount: { before: doc.amount, after: 0 },
        },
        metadata: {
          expenseCode: doc.expenseCode,
          propertyId: doc.propertyId.toString(),
          reason: body.reason,
        },
      },
      session,
    );
  });

  return toPublicExpense(updated!);
}

export async function listExpenses(
  workspace: WorkspaceContext,
  options: {
    propertyId?: string;
    category?: ExpenseCategory;
    status?: ExpenseStatus;
    from?: Date;
    to?: Date;
    limit?: number;
  } = {},
) {
  const filter: Record<string, unknown> = { workspaceId: workspace.id };

  if (options.propertyId) {
    if (!OBJECT_ID_RE.test(options.propertyId)) throw notFound();
    assertPropertyAccess(workspace, options.propertyId);
    filter.propertyId = new mongoose.Types.ObjectId(options.propertyId);
  } else if (workspace.assignedPropertyIds !== null) {
    filter.propertyId = mongoose.trusted({
      $in: workspace.assignedPropertyIds.map(
        (id) => new mongoose.Types.ObjectId(id),
      ),
    });
  }

  if (options.category) filter.category = options.category;
  if (options.status) filter.status = options.status;

  if (options.from || options.to) {
    const range: Record<string, Date> = {};
    if (options.from) range.$gte = options.from;
    if (options.to) range.$lte = options.to;
    filter.expenseDate = mongoose.trusted(range);
  }

  const limit = Math.min(Math.max(options.limit ?? 150, 1), 500);
  const docs = await Expense.find(filter)
    .sort({ expenseDate: -1, createdAt: -1 })
    .limit(limit)
    .lean();

  return docs.map(toPublicExpense);
}

export async function getExpenseAndCashFlowSummary(
  workspace: WorkspaceContext,
  options: { propertyId?: string; from?: Date; to?: Date } = {},
) {
  const scopeFilter: Record<string, unknown> = { workspaceId: workspace.id };

  if (options.propertyId) {
    if (!OBJECT_ID_RE.test(options.propertyId)) throw notFound();
    assertPropertyAccess(workspace, options.propertyId);
    scopeFilter.propertyId = new mongoose.Types.ObjectId(options.propertyId);
  } else if (workspace.assignedPropertyIds !== null) {
    scopeFilter.propertyId = mongoose.trusted({
      $in: workspace.assignedPropertyIds.map(
        (id) => new mongoose.Types.ObjectId(id),
      ),
    });
  }

  const now = new Date();
  const endOfToday = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );
  const periodFrom =
    options.from ??
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const periodTo = options.to ?? endOfToday;

  const [expenses, payments, ledgerEntries] = await Promise.all([
    Expense.find({
      ...scopeFilter,
      status: 'RECORDED',
      expenseDate: mongoose.trusted({ $gte: periodFrom, $lte: periodTo }),
    })
      .select('amount category method')
      .lean(),
    Payment.find({
      ...scopeFilter,
      paidAt: mongoose.trusted({ $gte: periodFrom, $lte: periodTo }),
    })
      .select('amount')
      .lean(),
    LedgerEntry.find({
      ...scopeFilter,
      entryDate: mongoose.trusted({ $gte: periodFrom, $lte: periodTo }),
    })
      .select('entryType direction amount')
      .lean(),
  ]);

  const byCategory: Record<string, number> = {};
  for (const cat of EXPENSE_CATEGORIES) byCategory[cat] = 0;

  const byMethod: Record<string, number> = {};
  for (const m of EXPENSE_METHODS) byMethod[m] = 0;

  let totalExpenses = 0;
  for (const e of expenses) {
    totalExpenses += e.amount;
    byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
    byMethod[e.method] = (byMethod[e.method] ?? 0) + e.amount;
  }

  let totalCashIn = 0;
  for (const p of payments) {
    totalCashIn += p.amount;
  }

  let recognizedRevenue = 0;
  for (const e of ledgerEntries) {
    if (
      e.entryType === 'RENTAL_CHARGE' ||
      e.entryType === 'ADDON_CHARGE' ||
      e.entryType === 'FEE_CHARGE' ||
      e.entryType === 'DEBIT_ADJUSTMENT' ||
      e.entryType === 'OVERPAYMENT_TIP'
    ) {
      recognizedRevenue += e.amount;
    } else if (
      e.entryType === 'DISCOUNT' ||
      e.entryType === 'CREDIT_ADJUSTMENT'
    ) {
      recognizedRevenue -= e.amount;
    } else if (e.entryType === 'REVERSAL' && e.direction === 'CREDIT') {
      recognizedRevenue -= e.amount;
    }
  }

  return {
    period: { from: periodFrom, to: periodTo },
    totalCashIn,
    totalExpenses,
    netCashFlow: totalCashIn - totalExpenses,
    recognizedRevenue,
    netOperatingProfit: recognizedRevenue - totalExpenses,
    expenseCount: expenses.length,
    byCategory,
    byMethod,
  };
}
