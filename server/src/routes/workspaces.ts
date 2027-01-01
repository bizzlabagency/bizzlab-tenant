import { randomBytes } from 'node:crypto';

import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose, { type Types } from 'mongoose';

import type { AppEnv } from '../config/env.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { requireRole, requireWorkspace } from '../middleware/workspace.js';
import { AuditLog } from '../models/audit-log.js';
import { Membership, type Role } from '../models/membership.js';
import {
  getWorkspaceOwnerId,
  Workspace,
  type WorkspaceFields,
} from '../models/workspace.js';
import { inviteBody, type InviteBody } from '../schemas/invitation.js';
import {
  memberAccessBody,
  workspaceBody,
  type MemberAccessBody,
  type WorkspaceBody,
} from '../schemas/workspace.js';
import { recordAudit } from '../services/audit.js';
import { buildWorkspaceInviteMessage } from '../services/email-templates.js';
import {
  createInvitation,
  listInvitations,
  revokeInvitation,
} from '../services/invitations.js';
import type { Mailer } from '../services/mailer.js';
import {
  changeMemberAccess,
  listMembers,
  removeMember,
} from '../services/members.js';
import {
  assertCanCreateWorkspaceInSession,
  assertWorkspaceFeature,
  getWorkspaceBillingUsage,
} from '../services/plan-enforcement.js';
import { createSessionService } from '../services/session.js';
import { AppError } from '../utils/app-error.js';
import { dashboardRouter } from './dashboard.js';
import { expenseRouter } from './expenses.js';
import { importRouter } from './imports.js';
import { notificationRouter } from './notifications.js';
import { paymentRouter } from './payments.js';
import { propertyRouter } from './properties.js';
import { rentalRouter } from './rentals.js';
import { reportRouter } from './reports.js';
import { tenantRouter } from './tenants.js';

const toPublicWorkspace = (
  workspace: WorkspaceFields & { _id: Types.ObjectId },
  role: Role,
  assignedPropertyIds: string[] | null,
  currentUserId: string,
) => ({
  id: workspace._id.toString(),
  name: workspace.name,
  slug: workspace.slug,
  role,
  assignedPropertyIds: role === 'owner' || role === 'admin' ? null : assignedPropertyIds,
  isOwner: getWorkspaceOwnerId(workspace).toString() === currentUserId,
});

const toSlug = (name: string): string => {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  return `${base || 'workspace'}-${randomBytes(4).toString('hex')}`;
};

export function workspaceRouter({ env, mailer }: { env: AppEnv; mailer: Mailer }) {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(authenticate(createSessionService(env)));

  router.post('/', validate({ body: workspaceBody }), async (req, res) => {
    const { name } = req.validated?.body as WorkspaceBody;
    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const workspaceId = new mongoose.Types.ObjectId();
    const slug = toSlug(name);

    await mongoose.connection.transaction(async (session) => {
      await assertCanCreateWorkspaceInSession(userId, session);
      await Workspace.create(
        [{ _id: workspaceId, name, slug, createdBy: userId, ownerId: userId }],
        { session },
      );
      await Membership.create(
        [{ workspaceId, userId, role: 'owner', assignedPropertyIds: null }],
        { session },
      );
      await recordAudit(
        {
          workspaceId,
          actorId: userId,
          action: 'workspace.created',
          entityType: 'workspace',
          entityId: workspaceId,
          changes: { name: { before: null, after: name } },
        },
        session,
      );
    });

    res.status(201).json({
      workspace: toPublicWorkspace(
        { _id: workspaceId, name, slug, createdBy: userId, ownerId: userId },
        'owner',
        null,
        req.user!.id,
      ),
    });
  });

  router.get('/', async (req, res) => {
    const memberships = await Membership.find({ userId: req.user!.id })
      .sort({ createdAt: 1 })
      .populate<{
        workspaceId: (WorkspaceFields & { _id: Types.ObjectId }) | null;
      }>('workspaceId');

    const workspaces = memberships.flatMap((m) =>
      m.workspaceId
        ? [
            toPublicWorkspace(
              m.workspaceId,
              m.role,
              m.assignedPropertyIds
                ? m.assignedPropertyIds.map((p) => p.toString())
                : null,
              req.user!.id,
            ),
          ]
        : [],
    );

    res.json({ workspaces });
  });

  router.get('/:workspaceId', requireWorkspace, async (req, res) => {
    const workspace = await Workspace.findById(req.workspace!.id);
    if (!workspace) {
      throw new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');
    }

    res.json({
      workspace: toPublicWorkspace(
        workspace,
        req.workspace!.role,
        req.workspace!.assignedPropertyIds,
        req.user!.id,
      ),
    });
  });

  router.patch(
    '/:workspaceId',
    requireWorkspace,
    requireRole('owner', 'admin'),
    validate({ body: workspaceBody }),
    async (req, res) => {
      const { name } = req.validated?.body as WorkspaceBody;

      let updated: (WorkspaceFields & { _id: Types.ObjectId }) | null = null;

      await mongoose.connection.transaction(async (session) => {
        const before = await Workspace.findById(req.workspace!.id).session(session);
        if (!before) {
          throw new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');
        }

        const prevName = before.name;
        before.name = name;
        await before.save({ session });
        updated = before;

        if (prevName !== name) {
          await recordAudit(
            {
              workspaceId: before._id,
              actorId: req.user!.id,
              action: 'workspace.updated',
              entityType: 'workspace',
              entityId: before._id,
              changes: { name: { before: prevName, after: name } },
            },
            session,
          );
        }
      });

      res.json({
        workspace: toPublicWorkspace(
          updated!,
          req.workspace!.role,
          req.workspace!.assignedPropertyIds,
          req.user!.id,
        ),
      });
    },
  );

  router.get('/:workspaceId/members', requireWorkspace, async (req, res) => {
    res.json({ members: await listMembers(req.workspace!.id) });
  });

  router.patch(
    '/:workspaceId/members/:userId',
    requireWorkspace,
    validate({ body: memberAccessBody }),
    async (req, res) => {
      const { role, assignedPropertyIds } = req.validated?.body as MemberAccessBody;

      await changeMemberAccess({
        workspaceId: req.workspace!.id,
        actorId: req.user!.id,
        targetId: String(req.params.userId),
        role,
        assignedPropertyIds,
      });

      res.status(204).end();
    },
  );

  router.delete(
    '/:workspaceId/members/:userId',
    requireWorkspace,
    async (req, res) => {
      await removeMember({
        workspaceId: req.workspace!.id,
        actorId: req.user!.id,
        targetId: String(req.params.userId),
      });

      res.status(204).end();
    },
  );

  const inviteLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: env.INVITE_RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `invite:${req.workspace!.id}`,
    handler: () => {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Terlalu banyak pengiriman undangan. Coba lagi beberapa saat lagi',
      );
    },
  });

  router.post(
    '/:workspaceId/invitations',
    requireWorkspace,
    requireRole('owner', 'admin'),
    inviteLimiter,
    validate({ body: inviteBody }),
    async (req, res) => {
      await assertWorkspaceFeature(req.workspace!.id, 'team_members');
      const { email, role, assignedPropertyIds } = req.validated?.body as InviteBody;

      const { token, ...invitation } = await createInvitation({
        secret: env.SESSION_SECRET,
        workspaceId: req.workspace!.id,
        actorId: req.user!.id,
        email,
        role,
        assignedPropertyIds,
      });

      const link = `${env.APP_PUBLIC_URL}/invite#token=${token}`;
      const workspace = await Workspace.findById(req.workspace!.id)
        .select('name')
        .lean();

      let emailSent = false;
      try {
        await mailer.send(
          buildWorkspaceInviteMessage({
            to: email,
            workspaceName: workspace?.name ?? 'BizzLab Tenant',
            inviterName: req.user!.name,
            role,
            inviteUrl: link,
            expiresDays: 7,
          }),
        );
        emailSent = true;
      } catch (error: unknown) {
        req.log.error(
          { err: error, workspaceId: req.workspace!.id, invitationId: invitation.id },
          'Gagal mengirim email undangan workspace',
        );
      }

      res.status(201).json({ invitation, link, emailSent });
    },
  );

  router.get(
    '/:workspaceId/invitations',
    requireWorkspace,
    requireRole('owner', 'admin'),
    async (req, res) => {
      res.json({ invitations: await listInvitations(req.workspace!.id) });
    },
  );

  router.delete(
    '/:workspaceId/invitations/:invitationId',
    requireWorkspace,
    requireRole('owner', 'admin'),
    async (req, res) => {
      await revokeInvitation({
        workspaceId: req.workspace!.id,
        actorId: req.user!.id,
        invitationId: String(req.params.invitationId),
      });

      res.status(204).end();
    },
  );

  // Audit Log viewer — hanya owner, admin, dan viewer (staff diblokir).
  router.get(
    '/:workspaceId/audit-logs',
    requireWorkspace,
    requireRole('owner', 'admin', 'viewer'),
    async (req, res) => {
      const rawLimit = Number(req.query.limit ?? 50);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200)
        : 50;

      const filter: Record<string, unknown> = {
        workspaceId: req.workspace!.id,
      };
      if (typeof req.query.entityType === 'string' && req.query.entityType.trim()) {
        filter.entityType = req.query.entityType.trim();
      }
      if (typeof req.query.action === 'string' && req.query.action.trim()) {
        filter.action = req.query.action.trim();
      }

      const logs = await AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();

      res.json({
        auditLogs: logs.map((l) => ({
          id: l._id.toString(),
          workspaceId: l.workspaceId.toString(),
          actorId: l.actorId ? l.actorId.toString() : null,
          action: l.action,
          entityType: l.entityType,
          entityId: l.entityId.toString(),
          changes: l.changes,
          metadata: l.metadata,
          createdAt: l.createdAt,
        })),
      });
    },
  );

  router.get('/:workspaceId/billing', requireWorkspace, async (req, res) => {
    const billing = await getWorkspaceBillingUsage(
      req.workspace!.id,
      req.user!.id,
    );
    res.json({
      ...billing,
      salesWhatsappNumber: env.SALES_WHATSAPP_NUMBER,
    });
  });

  router.use('/:workspaceId/properties', requireWorkspace, propertyRouter());
  router.use('/:workspaceId/tenants', requireWorkspace, tenantRouter({ env }));
  router.use('/:workspaceId/payments', requireWorkspace, paymentRouter({ env }));
  router.use('/:workspaceId/rentals', requireWorkspace, rentalRouter());
  router.use('/:workspaceId/dashboard', requireWorkspace, dashboardRouter());
  router.use('/:workspaceId/expenses', requireWorkspace, expenseRouter({ env }));
  router.use('/:workspaceId/notifications', requireWorkspace, notificationRouter());
  router.use('/:workspaceId/reports', requireWorkspace, reportRouter());
  router.use('/:workspaceId/imports', requireWorkspace, importRouter());

  return router;
}
