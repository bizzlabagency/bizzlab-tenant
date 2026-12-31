import { Router } from 'express';

interface HealthRouterOptions {
  isReady: () => Promise<boolean>;
}

export function healthRouter({ isReady }: HealthRouterOptions) {
  const router = Router();

  router.get('/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/ready', async (_req, res) => {
    const ready = await isReady();
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
    });
  });

  return router;
}
