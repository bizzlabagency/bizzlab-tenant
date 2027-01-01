import express, { Router } from 'express';

import type { AppEnv } from '../config/env.js';
import { idempotency } from '../middleware/idempotency.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/workspace.js';
import { LEDGER_CATEGORIES, type LedgerCategory } from '../models/ledger-entry.js';
import {
  ACCOUNT_STATUSES,
  TENANT_STATUSES,
  type AccountStatus,
  type TenantStatus,
} from '../models/tenant.js';
import {
  collectDepositBody,
  postAddonChargeBody,
  postAdjustmentBody,
  recordPaymentBody,
  recordRefundBody,
  releaseDepositBody,
  reverseLedgerEntryBody,
  type CollectDepositBody,
  type PostAddonChargeBody,
  type PostAdjustmentBody,
  type RecordPaymentBody,
  type RecordRefundBody,
  type ReleaseDepositBody,
  type ReverseLedgerEntryBody,
} from '../schemas/ledger.js';
import {
  createRegistrationLinkBody,
  privateProfileBody,
  type CreateRegistrationLinkBody,
  type PrivateProfileBody,
} from '../schemas/pii.js';
import {
  createTenantBody,
  updateTenantBody,
  type CreateTenantBody,
  type UpdateTenantBody,
} from '../schemas/tenant.js';
import { createPiiVaultService } from '../services/pii-vault.js';
import { exportTenantLedgerExcel } from '../services/excel-export.js';
import { buildTenantStatementPdf } from '../services/pdf-invoice.js';
import { assertWorkspaceFeature } from '../services/plan-enforcement.js';
import { createProofStorageService } from '../services/proof-storage.js';
import {
  applyDepositToLedger,
  collectDeposit,
  forfeitDeposit,
  listTenantDeposits,
  refundDeposit,
} from '../services/deposits.js';
import {
  getTenantLedger,
  getTenantStatement,
  postAddonCharge,
  postAdjustment,
  recordPayment,
  recordRefund,
  reverseLedgerEntry,
} from '../services/ledger-engine.js';
import {
  createTenant,
  getTenant,
  listTenants,
  updateTenant,
} from '../services/tenants.js';

function parseOptionalDate(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function tenantRouter({ env }: { env: AppEnv }) {
  const router = Router();
  const piiVault = createPiiVaultService(env);
  const proofStorage = createProofStorageService(env);
  const proofUploadJson = express.json({ limit: '8mb' });

  // --- Tenant Operational Profile (Data Umum) ---
  router.get('/', async (req, res) => {
    const search =
      typeof req.query.search === 'string' ? req.query.search : undefined;
    const rawStatus =
      typeof req.query.status === 'string' ? req.query.status : undefined;
    const status =
      rawStatus && (TENANT_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as TenantStatus)
        : undefined;
    const rawAcc =
      typeof req.query.accountStatus === 'string'
        ? req.query.accountStatus
        : undefined;
    const accountStatus =
      rawAcc && (ACCOUNT_STATUSES as readonly string[]).includes(rawAcc)
        ? (rawAcc as AccountStatus)
        : undefined;

    const tenants = await listTenants(req.workspace!.id, {
      search,
      status,
      accountStatus,
    });
    res.json({ tenants });
  });

  router.post(
    '/',
    requireRole('owner', 'admin', 'staff'),
    validate({ body: createTenantBody }),
    async (req, res) => {
      const tenant = await createTenant({
        workspaceId: req.workspace!.id,
        actorId: req.user!.id,
        body: req.validated?.body as CreateTenantBody,
      });
      res.status(201).json({ tenant });
    },
  );

  router.get('/:tenantId', async (req, res) => {
    const tenant = await getTenant(req.workspace!.id, String(req.params.tenantId));
    res.json({ tenant });
  });

  router.patch(
    '/:tenantId',
    requireRole('owner', 'admin', 'staff'),
    validate({ body: updateTenantBody }),
    async (req, res) => {
      const tenant = await updateTenant({
        workspaceId: req.workspace!.id,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as UpdateTenantBody,
      });
      res.json({ tenant });
    },
  );

  // --- Client Ledger ---
  router.get('/:tenantId/ledger', async (req, res) => {
    const rawCat =
      typeof req.query.category === 'string' ? req.query.category : undefined;
    const category =
      rawCat && (LEDGER_CATEGORIES as readonly string[]).includes(rawCat)
        ? (rawCat as LedgerCategory)
        : undefined;
    const rawLimit = Number(req.query.limit ?? 200);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 200;

    const ledger = await getTenantLedger(
      req.workspace!.id,
      String(req.params.tenantId),
      {
        from: parseOptionalDate(req.query.from),
        to: parseOptionalDate(req.query.to),
        category,
        limit,
      },
    );
    res.json(ledger);
  });

  router.get('/:tenantId/statement', async (req, res) => {
    const statement = await getTenantStatement(
      req.workspace!.id,
      String(req.params.tenantId),
      {
        from: parseOptionalDate(req.query.from),
        to: parseOptionalDate(req.query.to),
      },
    );
    res.json(statement);
  });

  router.get('/:tenantId/statement.pdf', async (req, res) => {
    const { filename, buffer } = await buildTenantStatementPdf({
      workspace: req.workspace!,
      tenantId: String(req.params.tenantId),
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  });

  router.get('/:tenantId/export-excel', async (req, res) => {
    await assertWorkspaceFeature(req.workspace!.id, 'excel_import_export');
    const { filename, buffer } = await exportTenantLedgerExcel({
      workspace: req.workspace!,
      tenantId: String(req.params.tenantId),
      actorId: req.user!.id,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  });

  router.post(
    '/:tenantId/charges/addon',
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: postAddonChargeBody }),
    async (req, res) => {
      const result = await postAddonCharge({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as PostAddonChargeBody,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:tenantId/charges/adjustment',
    requireRole('owner', 'admin'),
    idempotency({ required: true }),
    validate({ body: postAdjustmentBody }),
    async (req, res) => {
      const result = await postAdjustment({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as PostAdjustmentBody,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:tenantId/payments',
    proofUploadJson,
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: recordPaymentBody }),
    async (req, res) => {
      const body = req.validated?.body as RecordPaymentBody;
      if (body.proofFileBase64) {
        await assertWorkspaceFeature(req.workspace!.id, 'proof_upload');
      }
      const result = await recordPayment({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body,
        proofStorage,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:tenantId/ledger/:entryId/reverse',
    requireRole('owner', 'admin'),
    validate({ body: reverseLedgerEntryBody }),
    async (req, res) => {
      const { reason } = req.validated?.body as ReverseLedgerEntryBody;
      const result = await reverseLedgerEntry({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        entryId: String(req.params.entryId),
        actorId: req.user!.id,
        reason,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:tenantId/refunds',
    requireRole('owner', 'admin'),
    idempotency({ required: true }),
    validate({ body: recordRefundBody }),
    async (req, res) => {
      const result = await recordRefund({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as RecordRefundBody,
      });
      res.status(201).json(result);
    },
  );

  // --- Security Deposits ---
  router.get('/:tenantId/deposits', async (req, res) => {
    const deposits = await listTenantDeposits(
      req.workspace!.id,
      String(req.params.tenantId),
    );
    res.json({ deposits });
  });

  router.post(
    '/:tenantId/deposits/collect',
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: collectDepositBody }),
    async (req, res) => {
      const result = await collectDeposit({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as CollectDepositBody,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:tenantId/deposits/refund',
    requireRole('owner', 'admin'),
    idempotency({ required: true }),
    validate({ body: releaseDepositBody }),
    async (req, res) => {
      const result = await refundDeposit({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as ReleaseDepositBody,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:tenantId/deposits/apply',
    requireRole('owner', 'admin'),
    idempotency({ required: true }),
    validate({ body: releaseDepositBody }),
    async (req, res) => {
      const result = await applyDepositToLedger({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as ReleaseDepositBody,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:tenantId/deposits/forfeit',
    requireRole('owner', 'admin'),
    idempotency({ required: true }),
    validate({ body: releaseDepositBody }),
    async (req, res) => {
      const result = await forfeitDeposit({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as ReleaseDepositBody,
      });
      res.status(201).json(result);
    },
  );

  // --- Tombol "Daftar Pribadi" & PII Vault (2-Tier Privacy) ---
  router.get(
    '/:tenantId/registration-link',
    requireRole('owner', 'admin', 'staff'),
    async (req, res) => {
      const status = await piiVault.getRegistrationLinkStatus(
        req.workspace!.id,
        String(req.params.tenantId),
      );
      res.json(status);
    },
  );

  router.post(
    '/:tenantId/registration-link',
    requireRole('owner', 'admin', 'staff'),
    validate({ body: createRegistrationLinkBody }),
    async (req, res) => {
      await assertWorkspaceFeature(req.workspace!.id, 'pii_vault');
      const result = await piiVault.createRegistrationLink({
        workspace: req.workspace!,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as CreateRegistrationLinkBody,
      });
      res.status(201).json(result);
    },
  );

  router.delete(
    '/:tenantId/registration-link',
    requireRole('owner', 'admin', 'staff'),
    async (req, res) => {
      await piiVault.revokeRegistrationLink({
        workspaceId: req.workspace!.id,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
      });
      res.status(204).end();
    },
  );

  // Akses Data Pribadi (PII) KHUSUS owner & admin — staff & viewer diblokir (403)
  router.get(
    '/:tenantId/private-profile',
    requireRole('owner', 'admin'),
    async (req, res) => {
      const result = await piiVault.getPrivateProfileForAdmin({
        workspaceId: req.workspace!.id,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
      });
      res.json(result);
    },
  );

  router.put(
    '/:tenantId/private-profile',
    requireRole('owner', 'admin'),
    express.json({ limit: '8mb' }),
    validate({ body: privateProfileBody }),
    async (req, res) => {
      await assertWorkspaceFeature(req.workspace!.id, 'pii_vault');
      const result = await piiVault.upsertPrivateProfileByAdmin({
        workspaceId: req.workspace!.id,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
        body: req.validated?.body as PrivateProfileBody,
      });
      res.json(result);
    },
  );

  router.get(
    '/:tenantId/private-profile/id-document',
    requireRole('owner', 'admin'),
    async (req, res) => {
      const doc = await piiVault.downloadIdDocumentForAdmin({
        workspaceId: req.workspace!.id,
        tenantId: String(req.params.tenantId),
        actorId: req.user!.id,
      });
      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${doc.filename}"`,
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(doc.buffer);
    },
  );

  return router;
}
