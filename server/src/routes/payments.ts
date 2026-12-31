import { Router } from 'express';

import {
  getPaymentReceipt,
  listWorkspacePayments,
} from '../services/ledger-engine.js';

export function paymentRouter() {
  const router = Router();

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

  return router;
}
