import { Router } from 'express';

import { idempotency } from '../middleware/idempotency.js';
import { requirePropertyScope } from '../middleware/property-scope.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/workspace.js';
import { CATALOG_CATEGORIES, type CatalogCategory } from '../models/catalog-item.js';
import { ROOM_STATUSES, type RoomStatus } from '../models/room.js';
import {
  createCatalogItemBody,
  createRatePlanBody,
  updateCatalogItemBody,
  updateRatePlanBody,
  type CreateCatalogItemBody,
  type CreateRatePlanBody,
  type UpdateCatalogItemBody,
  type UpdateRatePlanBody,
} from '../schemas/catalog.js';
import {
  createPropertyBody,
  updatePropertyBody,
  type CreatePropertyBody,
  type UpdatePropertyBody,
} from '../schemas/property.js';
import {
  createRoomBody,
  createRoomTypeBody,
  updateRoomBody,
  updateRoomStatusBody,
  updateRoomTypeBody,
  type CreateRoomBody,
  type CreateRoomTypeBody,
  type UpdateRoomBody,
  type UpdateRoomStatusBody,
  type UpdateRoomTypeBody,
} from '../schemas/room.js';
import {
  stockAdjustmentBody,
  type StockAdjustmentBody,
} from '../schemas/release2.js';
import {
  adjustCatalogStock,
  createCatalogItem,
  createRatePlan,
  listCatalogItems,
  listRatePlans,
  listStockMovements,
  updateCatalogItem,
  updateRatePlan,
} from '../services/catalog.js';
import {
  createProperty,
  getProperty,
  listProperties,
  updateProperty,
} from '../services/properties.js';
import {
  createRoom,
  createRoomType,
  listRooms,
  listRoomTypes,
  updateRoom,
  updateRoomStatus,
  updateRoomType,
} from '../services/rooms.js';

export function propertyRouter() {
  const router = Router();

  // --- Properties ---
  router.get('/', async (req, res) => {
    const activeOnly = req.query.activeOnly === 'true';
    const properties = await listProperties(req.workspace!, { activeOnly });
    res.json({ properties });
  });

  router.post(
    '/',
    requireRole('owner', 'admin'),
    validate({ body: createPropertyBody }),
    async (req, res) => {
      const property = await createProperty({
        workspaceId: req.workspace!.id,
        actorId: req.user!.id,
        body: req.validated?.body as CreatePropertyBody,
      });
      res.status(201).json({ property });
    },
  );

  router.get('/:propertyId', requirePropertyScope, async (req, res) => {
    const property = await getProperty(req.workspace!.id, req.propertyId!);
    res.json({ property });
  });

  router.patch(
    '/:propertyId',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: updatePropertyBody }),
    async (req, res) => {
      const property = await updateProperty({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        actorId: req.user!.id,
        body: req.validated?.body as UpdatePropertyBody,
      });
      res.json({ property });
    },
  );

  // --- Room Types ---
  router.get('/:propertyId/room-types', requirePropertyScope, async (req, res) => {
    const activeOnly = req.query.activeOnly === 'true';
    const roomTypes = await listRoomTypes(req.workspace!.id, req.propertyId!, {
      activeOnly,
    });
    res.json({ roomTypes });
  });

  router.post(
    '/:propertyId/room-types',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: createRoomTypeBody }),
    async (req, res) => {
      const roomType = await createRoomType({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        actorId: req.user!.id,
        body: req.validated?.body as CreateRoomTypeBody,
      });
      res.status(201).json({ roomType });
    },
  );

  router.patch(
    '/:propertyId/room-types/:roomTypeId',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: updateRoomTypeBody }),
    async (req, res) => {
      const roomType = await updateRoomType({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        roomTypeId: String(req.params.roomTypeId),
        actorId: req.user!.id,
        body: req.validated?.body as UpdateRoomTypeBody,
      });
      res.json({ roomType });
    },
  );

  // --- Rooms ---
  router.get('/:propertyId/rooms', requirePropertyScope, async (req, res) => {
    const rawStatus =
      typeof req.query.status === 'string' ? req.query.status : undefined;
    const status =
      rawStatus && (ROOM_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as RoomStatus)
        : undefined;
    const roomTypeId =
      typeof req.query.roomTypeId === 'string' ? req.query.roomTypeId : undefined;
    const floor =
      typeof req.query.floor === 'string' ? req.query.floor : undefined;

    const rooms = await listRooms(req.workspace!.id, req.propertyId!, {
      status,
      roomTypeId,
      floor,
    });
    res.json({ rooms });
  });

  router.post(
    '/:propertyId/rooms',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: createRoomBody }),
    async (req, res) => {
      const room = await createRoom({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        actorId: req.user!.id,
        body: req.validated?.body as CreateRoomBody,
      });
      res.status(201).json({ room });
    },
  );

  router.patch(
    '/:propertyId/rooms/:roomId',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: updateRoomBody }),
    async (req, res) => {
      const room = await updateRoom({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        roomId: String(req.params.roomId),
        actorId: req.user!.id,
        body: req.validated?.body as UpdateRoomBody,
      });
      res.json({ room });
    },
  );

  // Staff operasional boleh memperbarui status kebersihan/maintenance kamar.
  router.patch(
    '/:propertyId/rooms/:roomId/status',
    requirePropertyScope,
    requireRole('owner', 'admin', 'staff'),
    validate({ body: updateRoomStatusBody }),
    async (req, res) => {
      const room = await updateRoomStatus({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        roomId: String(req.params.roomId),
        actorId: req.user!.id,
        body: req.validated?.body as UpdateRoomStatusBody,
      });
      res.json({ room });
    },
  );

  // --- Rate Plans ---
  router.get('/:propertyId/rate-plans', requirePropertyScope, async (req, res) => {
    const activeOnly = req.query.activeOnly === 'true';
    const roomId =
      typeof req.query.roomId === 'string' ? req.query.roomId : undefined;

    const ratePlans = await listRatePlans(req.workspace!.id, req.propertyId!, {
      roomId,
      activeOnly,
    });
    res.json({ ratePlans });
  });

  router.post(
    '/:propertyId/rate-plans',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: createRatePlanBody }),
    async (req, res) => {
      const ratePlan = await createRatePlan({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        actorId: req.user!.id,
        body: req.validated?.body as CreateRatePlanBody,
      });
      res.status(201).json({ ratePlan });
    },
  );

  router.patch(
    '/:propertyId/rate-plans/:ratePlanId',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: updateRatePlanBody }),
    async (req, res) => {
      const ratePlan = await updateRatePlan({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        ratePlanId: String(req.params.ratePlanId),
        actorId: req.user!.id,
        body: req.validated?.body as UpdateRatePlanBody,
      });
      res.json({ ratePlan });
    },
  );

  // --- Add-on Catalog Items ---
  router.get('/:propertyId/catalog-items', requirePropertyScope, async (req, res) => {
    const activeOnly = req.query.activeOnly === 'true';
    const rawCat =
      typeof req.query.category === 'string' ? req.query.category : undefined;
    const category =
      rawCat && (CATALOG_CATEGORIES as readonly string[]).includes(rawCat)
        ? (rawCat as CatalogCategory)
        : undefined;

    const catalogItems = await listCatalogItems(
      req.workspace!.id,
      req.propertyId!,
      { category, activeOnly },
    );
    res.json({ catalogItems });
  });

  router.post(
    '/:propertyId/catalog-items',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: createCatalogItemBody }),
    async (req, res) => {
      const catalogItem = await createCatalogItem({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        actorId: req.user!.id,
        body: req.validated?.body as CreateCatalogItemBody,
      });
      res.status(201).json({ catalogItem });
    },
  );

  router.patch(
    '/:propertyId/catalog-items/:catalogItemId',
    requirePropertyScope,
    requireRole('owner', 'admin'),
    validate({ body: updateCatalogItemBody }),
    async (req, res) => {
      const catalogItem = await updateCatalogItem({
        workspaceId: req.workspace!.id,
        propertyId: req.propertyId!,
        catalogItemId: String(req.params.catalogItemId),
        actorId: req.user!.id,
        body: req.validated?.body as UpdateCatalogItemBody,
      });
      res.json({ catalogItem });
    },
  );

  router.post(
    '/:propertyId/catalog-items/:catalogItemId/stock',
    requirePropertyScope,
    requireRole('owner', 'admin', 'staff'),
    idempotency({ required: true }),
    validate({ body: stockAdjustmentBody }),
    async (req, res) => {
      const result = await adjustCatalogStock({
        workspace: req.workspace!,
        propertyId: req.propertyId!,
        catalogItemId: String(req.params.catalogItemId),
        actorId: req.user!.id,
        body: req.validated?.body as StockAdjustmentBody,
      });
      res.status(201).json(result);
    },
  );

  router.get(
    '/:propertyId/catalog-items/:catalogItemId/stock-movements',
    requirePropertyScope,
    async (req, res) => {
      const rawLimit = Number(req.query.limit ?? 50);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
      const movements = await listStockMovements(
        req.workspace!.id,
        req.propertyId!,
        String(req.params.catalogItemId),
        limit,
      );
      res.json({ movements });
    },
  );

  return router;
}
