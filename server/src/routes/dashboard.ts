import { Router } from 'express';

import { getDashboardSummary } from '../services/dashboard.js';

function parseOptionalDate(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function dashboardRouter() {
  const router = Router();

  router.get('/summary', async (req, res) => {
    const propertyId =
      typeof req.query.propertyId === 'string'
        ? req.query.propertyId
        : undefined;

    const summary = await getDashboardSummary(req.workspace!, {
      propertyId,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
    });
    res.json(summary);
  });

  return router;
}
