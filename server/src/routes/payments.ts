import { Router } from 'express';

import type { AppEnv } from '../config/env.js';
import {
  getPaymentProof,
  getPaymentReceipt,
  listWorkspacePayments,
} from '../services/ledger-engine.js';
import { buildPaymentReceiptPdf } from '../services/pdf-invoice.js';
import { createProofStorageService } from '../services/proof-storage.js';

export function paymentRouter({ env }: { env: AppEnv }) {
  const router = Router();
  const proofStorage = createProofStorageService(env);

  router.get('/', async (req, res) => {
    const propertyId =
      typeof req.query.propertyId === 'string'
        ? req.query.propertyId
        : undefined;
    const tenantId =
      typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const rawLimit = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 100;

    const payments = await listWorkspacePayments(req.workspace!, {
      propertyId,
      tenantId,
      limit,
    });
    res.json({ payments });
  });

  router.get('/:paymentId/receipt', async (req, res) => {
    const receipt = await getPaymentReceipt(
      req.workspace!.id,
      String(req.params.paymentId),
    );
    res.json(receipt);
  });

  router.get('/:paymentId/receipt.pdf', async (req, res) => {
    const { filename, buffer } = await buildPaymentReceiptPdf({
      workspace: req.workspace!,
      paymentId: String(req.params.paymentId),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  });

  router.get('/:paymentId/proof', async (req, res) => {
    const { buffer, mimeType, filename } = await getPaymentProof({
      workspace: req.workspace!,
      paymentId: String(req.params.paymentId),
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

  return router;
}
