import { Router } from 'express';

import type { AppEnv } from '../config/env.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { acceptBody, type AcceptBody } from '../schemas/invitation.js';
import { acceptInvitation } from '../services/invitations.js';
import { createSessionService } from '../services/session.js';

export function invitationRouter({ env }: { env: AppEnv }) {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(authenticate(createSessionService(env)));

  // Token dikirim di body agar tidak tercatat di log URL.
  router.post('/accept', validate({ body: acceptBody }), async (req, res) => {
    const { token } = req.validated?.body as AcceptBody;

    res.json(
      await acceptInvitation({
        secret: env.SESSION_SECRET,
        token,
        userId: req.user!.id,
        email: req.user!.email,
      }),
    );
  });

  return router;
}
