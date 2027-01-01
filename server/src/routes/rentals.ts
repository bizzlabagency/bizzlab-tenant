import { Router } from 'express';

import { idempotency } from '../middleware/idempotency.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/workspace.js';
import { BOOKING_STATUSES, type BookingStatus } from '../models/rental-transaction.js';
import {
  addLateFeeBody,
  cancelRentalBody,
  checkInRentalBody,
  checkOutRentalBody,
  createRentalBody,
  extendRentalBody,
  quoteRentalBody,
  type AddLateFeeBody,
  type CancelRentalBody,
  type CheckInRentalBody,
  type CheckOutRentalBody,
  type CreateRentalBody,
  type ExtendRentalBody,
  type QuoteRentalBody,
} from '../schemas/rental.js';
import {
  runRecurringBillingBody,
  type RunRecurringBillingBody,
} from '../schemas/release2.js';
import {
  listDueRecurringRentals,
  runRecurringBilling,
} from '../services/recurring-billing.js';
import { buildRentalInvoicePdf } from '../services/pdf-invoice.js';
import { assertWorkspaceFeature } from '../services/plan-enforcement.js';
import {
  addLateFee,
  cancelRental,
  checkInRental,
  checkOutRental,
  createRental,
  extendRental,
  getRental,
  listRentals,
  quoteRental,
} from '../services/rental-engine.js';

function parseOptionalDate(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function rentalRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const propertyId =
      typeof req.query.propertyId === 'string'
        ? req.query.propertyId
        : undefined;
    const roomId =
      typeof req.query.roomId === 'string' ? req.query.roomId : undefined;
    const tenantId =
      typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const rawStatus =
      typeof req.query.bookingStatus === 'string'
        ? req.query.bookingStatus
        : undefined;
    const bookingStatus =
      rawStatus && (BOOKING_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as BookingStatus)
        : undefined;
    const rawLimit = Number(req.query.limit ?? 200);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 200;

    const rentals = await listRentals(req.workspace!, {
      propertyId,
      roomId,
      tenantId,
      bookingStatus,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
      limit,
    });
    res.json({ rentals });
  });

  router.post(
    '/quote',
    requireRole('owner', 'admin', 'staff'),
    validate({ body: quoteRentalBody }),
    async (req, res) => {
      const quote = await quoteRental({
        workspace: req.workspace!,
        body: req.validated?.body as QuoteRentalBody,
      });
      res.json(quote);
    },
  );

  router.post(
    '/',
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: createRentalBody }),
    async (req, res) => {
      const result = await createRental({
        workspace: req.workspace!,
        actorId: req.user!.id,
        body: req.validated?.body as CreateRentalBody,
      });
      res.status(201).json(result);
    },
  );

  router.get('/recurring/due', async (req, res) => {
    const propertyId =
      typeof req.query.propertyId === 'string' && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;
    const rawLead = Number(req.query.leadDays ?? 3);
    const leadDays = Number.isFinite(rawLead) ? rawLead : 3;
    const dueRentals = await listDueRecurringRentals(req.workspace!, {
      propertyId,
      leadDays,
    });
    res.json({ dueRentals });
  });

  router.post(
    '/recurring/run',
    requireRole('owner', 'admin'),
    validate({ body: runRecurringBillingBody }),
    async (req, res) => {
      await assertWorkspaceFeature(req.workspace!.id, 'recurring_billing');
      const result = await runRecurringBilling({
        workspace: req.workspace!,
        actorId: req.user!.id,
        body: req.validated?.body as RunRecurringBillingBody,
      });
      res.json(result);
    },
  );

  router.get('/:rentalId/invoice.pdf', async (req, res) => {
    const { filename, buffer } = await buildRentalInvoicePdf({
      workspace: req.workspace!,
      rentalId: String(req.params.rentalId),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  });

  router.get('/:rentalId', async (req, res) => {
    const rental = await getRental(req.workspace!, String(req.params.rentalId));
    res.json({ rental });
  });

  router.post(
    '/:rentalId/check-in',
    requireRole('owner', 'admin', 'staff'),
    validate({ body: checkInRentalBody }),
    async (req, res) => {
      const result = await checkInRental({
        workspace: req.workspace!,
        rentalId: String(req.params.rentalId),
        actorId: req.user!.id,
        body: req.validated?.body as CheckInRentalBody,
      });
      res.json(result);
    },
  );

  router.post(
    '/:rentalId/extend',
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: extendRentalBody }),
    async (req, res) => {
      const result = await extendRental({
        workspace: req.workspace!,
        rentalId: String(req.params.rentalId),
        actorId: req.user!.id,
        body: req.validated?.body as ExtendRentalBody,
      });
      res.json(result);
    },
  );

  router.post(
    '/:rentalId/late-fee',
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: addLateFeeBody }),
    async (req, res) => {
      const result = await addLateFee({
        workspace: req.workspace!,
        rentalId: String(req.params.rentalId),
        actorId: req.user!.id,
        body: req.validated?.body as AddLateFeeBody,
      });
      res.status(201).json(result);
    },
  );

  router.post(
    '/:rentalId/check-out',
    requireRole('owner', 'admin', 'staff'),
    validate({ body: checkOutRentalBody }),
    async (req, res) => {
      const result = await checkOutRental({
        workspace: req.workspace!,
        rentalId: String(req.params.rentalId),
        actorId: req.user!.id,
        body: req.validated?.body as CheckOutRentalBody,
      });
      res.json(result);
    },
  );

  router.post(
    '/:rentalId/cancel',
    requireRole('owner', 'admin', 'staff'),
    validate({ body: cancelRentalBody }),
    async (req, res) => {
      const result = await cancelRental({
        workspace: req.workspace!,
        rentalId: String(req.params.rentalId),
        actorId: req.user!.id,
        body: req.validated?.body as CancelRentalBody,
      });
      res.json(result);
    },
  );

  return router;
}
