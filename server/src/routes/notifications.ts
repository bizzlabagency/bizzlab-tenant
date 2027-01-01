import { Router } from 'express';

import { getWorkspaceNotifications } from '../services/notifications.js';

export function notificationRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const propertyId =
      typeof req.query.propertyId === 'string' && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;

    const notifications = await getWorkspaceNotifications(req.workspace!, {
      propertyId,
    });
    res.json(notifications);
  });

  return router;
}
