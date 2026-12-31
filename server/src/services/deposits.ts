import mongoose, { type Types } from 'mongoose';

import type { WorkspaceContext } from '../middleware/workspace.js';
import {
  DepositLedger,
  type DepositLedgerDocument,
  type DepositLedgerFields,
} from '../models/deposit-ledger.js';
import type { TenantDocument } from '../models/tenant.js';
import type {
  CollectDepositBody,
  ReleaseDepositBody,
} from '../schemas/ledger.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';
import { nextDocumentCode } from './counter.js';
import {
  assertPropertyInWorkspace,
  lockTenant,
  recordPaymentInSession,
  toPublicPayment,
} from './ledger-engine.js';
import { toPublicTenant } from './tenants.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

export function toPublicDeposit(
  doc: (DepositLedgerFields & { _id: Types.ObjectId }) | DepositLedgerDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    tenantId: doc.tenantId.toString(),
    rentalTransactionId: doc.rentalTransactionId
      ? doc.rentalTransactionId.toString()
      : null,
    depositCode: doc.depositCode,
    eventType: doc.eventType,
    amount: doc.amount,
    method: doc.method,
    linkedPaymentId: doc.linkedPaymentId ? doc.linkedPaymentId.toString() : null,
    eventDate: doc.eventDate,
    notes: doc.notes,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt ?? null,
  };
}

export async function listTenantDeposits(workspaceId: string, tenantId: string) {
  if (!OBJECT_ID_RE.test(tenantId)) throw notFound();
  const docs = await DepositLedger.find({ workspaceId, tenantId })
    .sort({ eventDate: -1 })
    .lean();
  return docs.map(toPublicDeposit);
}

export async function collectDeposit(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: CollectDepositBody;
}) {
  const { workspace, tenantId, actorId, body } = input;
  let created: DepositLedgerDocument | null = null;
  let resultTenant: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const tenant = await lockTenant(workspace.id, tenantId, session);
    const eventDate = body.eventDate ? new Date(body.eventDate) : new Date();
    const depositCode = await nextDocumentCode(
      workspace.id,
      'DEP',
      eventDate,
      session,
    );

    const [doc] = await DepositLedger.create(
      [
        {
          workspaceId: workspace.id,
          propertyId,
          tenantId: tenant._id,
          rentalTransactionId: body.rentalTransactionId
            ? new mongoose.Types.ObjectId(body.rentalTransactionId)
            : null,
          depositCode,
          eventType: 'COLLECTED',
          amount: body.amount,
          method: body.method,
          linkedPaymentId: null,
          eventDate,
          notes: body.notes ?? '',
          createdBy: actorId,
        },
      ],
      { session },
    );

    tenant.balanceSummary.depositHeld += body.amount;
    await tenant.save({ session });

    created = doc;
    resultTenant = tenant;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'deposit.collected',
        entityType: 'deposit_ledger',
        entityId: doc._id,
        changes: {
          amount: { before: null, after: body.amount },
          depositHeld: {
            before: tenant.balanceSummary.depositHeld - body.amount,
            after: tenant.balanceSummary.depositHeld,
          },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          propertyId: propertyId.toString(),
          depositCode,
        },
      },
      session,
    );
  });

  return {
    deposit: toPublicDeposit(created!),
    tenant: toPublicTenant(resultTenant!),
  };
}

export async function refundDeposit(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: ReleaseDepositBody;
}) {
  const { workspace, tenantId, actorId, body } = input;
  let created: DepositLedgerDocument | null = null;
  let resultTenant: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const tenant = await lockTenant(workspace.id, tenantId, session);

    if (body.amount > tenant.balanceSummary.depositHeld) {
      throw new AppError(
        400,
        'INSUFFICIENT_DEPOSIT',
        `Nominal melebihi Security Deposit ditahan (${tenant.balanceSummary.depositHeld})`,
      );
    }

    const eventDate = body.eventDate ? new Date(body.eventDate) : new Date();
    const depositCode = await nextDocumentCode(
      workspace.id,
      'DEP',
      eventDate,
      session,
    );

    const [doc] = await DepositLedger.create(
      [
        {
          workspaceId: workspace.id,
          propertyId,
          tenantId: tenant._id,
          rentalTransactionId: body.rentalTransactionId
            ? new mongoose.Types.ObjectId(body.rentalTransactionId)
            : null,
          depositCode,
          eventType: 'REFUNDED',
          amount: body.amount,
          method: body.method ?? 'CASH',
          linkedPaymentId: null,
          eventDate,
          notes: body.notes ?? '',
          createdBy: actorId,
        },
      ],
      { session },
    );

    const beforeHeld = tenant.balanceSummary.depositHeld;
    tenant.balanceSummary.depositHeld -= body.amount;
    await tenant.save({ session });

    created = doc;
    resultTenant = tenant;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'deposit.refunded',
        entityType: 'deposit_ledger',
        entityId: doc._id,
        changes: {
          amount: { before: null, after: body.amount },
          depositHeld: { before: beforeHeld, after: tenant.balanceSummary.depositHeld },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          propertyId: propertyId.toString(),
          depositCode,
        },
      },
      session,
    );
  });

  return {
    deposit: toPublicDeposit(created!),
    tenant: toPublicTenant(resultTenant!),
  };
}

/**
 * Menggunakan Security Deposit untuk melunasi tunggakan di Client Ledger secara atomik (Auto-FIFO).
 */
export async function applyDepositToLedger(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: ReleaseDepositBody;
}) {
  const { workspace, tenantId, actorId, body } = input;
  let created: DepositLedgerDocument | null = null;
  let resultTenant: TenantDocument | null = null;
  let linkedPayment: ReturnType<typeof toPublicPayment> | null = null;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const tenant = await lockTenant(workspace.id, tenantId, session);

    if (body.amount > tenant.balanceSummary.depositHeld) {
      throw new AppError(
        400,
        'INSUFFICIENT_DEPOSIT',
        `Nominal melebihi Security Deposit ditahan (${tenant.balanceSummary.depositHeld})`,
      );
    }

    const eventDate = body.eventDate ? new Date(body.eventDate) : new Date();
    const depositCode = await nextDocumentCode(
      workspace.id,
      'DEP',
      eventDate,
      session,
    );

    const paymentResult = await recordPaymentInSession({
      workspaceId: workspace.id,
      propertyId,
      tenant,
      actorId,
      amount: body.amount,
      method: 'DEPOSIT_TRANSFER',
      externalRef: depositCode,
      paidAt: eventDate,
      allocationMode: 'AUTO_FIFO',
      overpaymentHandling: 'CREDIT_BALANCE',
      notes: body.notes
        ? `Pemotongan Security Deposit (${depositCode}): ${body.notes}`
        : `Pemotongan Security Deposit (${depositCode})`,
      session,
    });

    const beforeHeld = tenant.balanceSummary.depositHeld;
    tenant.balanceSummary.depositHeld -= body.amount;
    await tenant.save({ session });

    const [doc] = await DepositLedger.create(
      [
        {
          workspaceId: workspace.id,
          propertyId,
          tenantId: tenant._id,
          rentalTransactionId: body.rentalTransactionId
            ? new mongoose.Types.ObjectId(body.rentalTransactionId)
            : null,
          depositCode,
          eventType: 'APPLIED_TO_LEDGER',
          amount: body.amount,
          method: 'DEPOSIT_TRANSFER',
          linkedPaymentId: paymentResult.payment._id,
          eventDate,
          notes: body.notes ?? '',
          createdBy: actorId,
        },
      ],
      { session },
    );

    created = doc;
    resultTenant = tenant;
    linkedPayment = toPublicPayment(paymentResult.payment);

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'deposit.applied_to_ledger',
        entityType: 'deposit_ledger',
        entityId: doc._id,
        changes: {
          amount: { before: null, after: body.amount },
          depositHeld: { before: beforeHeld, after: tenant.balanceSummary.depositHeld },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          propertyId: propertyId.toString(),
          depositCode,
          linkedPaymentId: paymentResult.payment._id.toString(),
        },
      },
      session,
    );
  });

  return {
    deposit: toPublicDeposit(created!),
    payment: linkedPayment!,
    tenant: toPublicTenant(resultTenant!),
  };
}

export async function forfeitDeposit(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  body: ReleaseDepositBody;
}) {
  const { workspace, tenantId, actorId, body } = input;
  let created: DepositLedgerDocument | null = null;
  let resultTenant: TenantDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const propertyId = await assertPropertyInWorkspace(
      workspace,
      body.propertyId,
      session,
    );
    const tenant = await lockTenant(workspace.id, tenantId, session);

    if (body.amount > tenant.balanceSummary.depositHeld) {
      throw new AppError(
        400,
        'INSUFFICIENT_DEPOSIT',
        `Nominal melebihi Security Deposit ditahan (${tenant.balanceSummary.depositHeld})`,
      );
    }

    const eventDate = body.eventDate ? new Date(body.eventDate) : new Date();
    const depositCode = await nextDocumentCode(
      workspace.id,
      'DEP',
      eventDate,
      session,
    );

    const [doc] = await DepositLedger.create(
      [
        {
          workspaceId: workspace.id,
          propertyId,
          tenantId: tenant._id,
          rentalTransactionId: body.rentalTransactionId
            ? new mongoose.Types.ObjectId(body.rentalTransactionId)
            : null,
          depositCode,
          eventType: 'FORFEITED',
          amount: body.amount,
          method: 'DEPOSIT_TRANSFER',
          linkedPaymentId: null,
          eventDate,
          notes: body.notes ?? '',
          createdBy: actorId,
        },
      ],
      { session },
    );

    const beforeHeld = tenant.balanceSummary.depositHeld;
    tenant.balanceSummary.depositHeld -= body.amount;
    await tenant.save({ session });

    created = doc;
    resultTenant = tenant;

    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'deposit.forfeited',
        entityType: 'deposit_ledger',
        entityId: doc._id,
        changes: {
          amount: { before: null, after: body.amount },
          depositHeld: { before: beforeHeld, after: tenant.balanceSummary.depositHeld },
        },
        metadata: {
          tenantId: tenant._id.toString(),
          propertyId: propertyId.toString(),
          depositCode,
        },
      },
      session,
    );
  });

  return {
    deposit: toPublicDeposit(created!),
    tenant: toPublicTenant(resultTenant!),
  };
}
