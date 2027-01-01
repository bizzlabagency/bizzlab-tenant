import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';

import type { AppEnv } from '../config/env.js';
import {
  PLAN_LIMITS,
  resolveEffectivePlan,
  resolveEffectivePlanExpiresAt,
  resolveEffectiveTheme,
  USER_PLANS,
  type UserTheme,
} from '../config/plans.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { AuditLog } from '../models/audit-log.js';
import { Property } from '../models/property.js';
import { Room } from '../models/room.js';
import { User } from '../models/user.js';
import { Workspace } from '../models/workspace.js';
import { createSessionService } from '../services/session.js';
import { AppError } from '../utils/app-error.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

const updateAccountPlanBody = z.strictObject({
  plan: z.enum(USER_PLANS),
  durationDays: z.number().int().min(1).max(3650).optional(),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
  note: z.string().trim().max(300).optional(),
});

type UpdateAccountPlanBody = z.infer<typeof updateAccountPlanBody>;

export function adminPlansRouter({ env }: { env: AppEnv }) {
  const router = Router();
  const sessions = createSessionService(env);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(authenticate(sessions));

  // Hanya Super-Admin (terdaftar di SUPER_ADMIN_EMAILS) — selain itu kembalikan 404 agar tidak membocorkan rute.
  router.use((req, _res, next) => {
    const email = req.user?.email.toLowerCase() ?? '';
    if (!env.SUPER_ADMIN_EMAILS.includes(email)) {
      throw new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');
    }
    next();
  });

  router.get('/accounts', async (req, res) => {
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filter: Record<string, unknown> = {};
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, 'i');
      filter.$or = [{ email: re }, { name: re }];
    }

    const users = await User.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const userIds = users.map((u) => u._id);
    const workspaces = await Workspace.find({
      $or: [
        { ownerId: mongoose.trusted({ $in: userIds }) },
        { ownerId: null, createdBy: mongoose.trusted({ $in: userIds }) },
      ],
    })
      .select('_id ownerId createdBy name')
      .lean();

    const wsIds = workspaces.map((w) => w._id);
    const [propCounts, roomCounts] = await Promise.all([
      Property.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
        { $match: { workspaceId: { $in: wsIds } } },
        { $group: { _id: '$workspaceId', count: { $sum: 1 } } },
      ]),
      Room.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
        {
          $match: {
            workspaceId: { $in: wsIds },
            operationalStatus: { $ne: 'INACTIVE' },
          },
        },
        { $group: { _id: '$workspaceId', count: { $sum: 1 } } },
      ]),
    ]);

    const propMap = new Map(propCounts.map((p) => [p._id.toString(), p.count]));
    const roomMap = new Map(roomCounts.map((r) => [r._id.toString(), r.count]));

    const accounts = users.map((u) => {
      const uid = u._id.toString();
      const owned = workspaces.filter(
        (w) => (w.ownerId ?? w.createdBy).toString() === uid,
      );
      const totalProperties = owned.reduce(
        (s, w) => s + (propMap.get(w._id.toString()) ?? 0),
        0,
      );
      const totalRooms = owned.reduce(
        (s, w) => s + (roomMap.get(w._id.toString()) ?? 0),
        0,
      );

      const effectivePlan = resolveEffectivePlan(u);
      return {
        id: uid,
        name: u.name,
        email: u.email,
        emailVerified: Boolean(u.emailVerifiedAt),
        plan: effectivePlan,
        storedPlan: u.plan,
        planExpiresAt: resolveEffectivePlanExpiresAt(u),
        theme: resolveEffectiveTheme(u),
        ownedWorkspaces: owned.length,
        totalProperties,
        totalActiveRooms: totalRooms,
        createdAt: u.createdAt ?? null,
      };
    });

    res.json({
      accounts,
      catalog: {
        free: PLAN_LIMITS.free,
        pro: PLAN_LIMITS.pro,
      },
    });
  });

  router.patch(
    '/accounts/:userId/plan',
    validate({ body: updateAccountPlanBody }),
    async (req, res) => {
      const targetId = String(req.params.userId);
      if (!OBJECT_ID_RE.test(targetId)) {
        throw new AppError(404, 'NOT_FOUND', 'Akun tidak ditemukan');
      }
      const body = req.validated?.body as UpdateAccountPlanBody;

      let updated: {
        id: string;
        name: string;
        email: string;
        plan: 'free' | 'pro';
        planExpiresAt: Date | null;
        theme: UserTheme;
      } | null = null;

      await mongoose.connection.transaction(async (session) => {
        const user = await User.findById(targetId).session(session);
        if (!user) {
          throw new AppError(404, 'NOT_FOUND', 'Akun tidak ditemukan');
        }

        const beforePlan = resolveEffectivePlan(user);
        const beforeExp = resolveEffectivePlanExpiresAt(user);

        if (body.plan === 'free') {
          user.plan = 'free';
          user.planExpiresAt = null;
          user.theme = 'default';
        } else {
          user.plan = 'pro';
          if (body.expiresAt !== undefined) {
            user.planExpiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
          } else if (body.durationDays) {
            const base =
              user.planExpiresAt && user.planExpiresAt.getTime() > Date.now()
                ? user.planExpiresAt.getTime()
                : Date.now();
            user.planExpiresAt = new Date(base + body.durationDays * 86_400_000);
          } else {
            user.planExpiresAt = new Date(Date.now() + 30 * 86_400_000);
          }
        }
        user.planLockVersion = (user.planLockVersion ?? 0) + 1;
        await user.save({ session });

        // Catat jejak audit pada workspace pertama milik akun (jika ada)
        const firstWs = await Workspace.findOne({
          $or: [{ ownerId: user._id }, { ownerId: null, createdBy: user._id }],
        })
          .select('_id')
          .session(session)
          .lean();

        if (firstWs) {
          await AuditLog.create(
            [
              {
                workspaceId: firstWs._id,
                actorId: new mongoose.Types.ObjectId(req.user!.id),
                action: 'subscription.updated',
                entityType: 'user',
                entityId: user._id,
                changes: {
                  plan: { before: beforePlan, after: resolveEffectivePlan(user) },
                  planExpiresAt: {
                    before: beforeExp?.toISOString() ?? null,
                    after: user.planExpiresAt?.toISOString() ?? null,
                  },
                },
                metadata: {
                  note: body.note ?? '',
                  updatedBySuperAdmin: req.user!.email,
                },
              },
            ],
            { session },
          );
        }

        updated = {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          plan: resolveEffectivePlan(user),
          planExpiresAt: resolveEffectivePlanExpiresAt(user),
          theme: resolveEffectiveTheme(user),
        };
      });

      res.json({ account: updated });
    },
  );

  return router;
}
