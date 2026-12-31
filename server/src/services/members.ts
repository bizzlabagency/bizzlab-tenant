import mongoose, { type ClientSession, type Types } from 'mongoose';

import { Membership, type Role } from '../models/membership.js';
import type { UserDocument } from '../models/user.js';
import { getWorkspaceOwnerId, Workspace } from '../models/workspace.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';

interface MemberAction {
  workspaceId: string;
  actorId: string;
  targetId: string;
}

const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');
const forbidden = () =>
  new AppError(403, 'FORBIDDEN', 'Anda tidak punya akses');
const ownerProtected = (message: string) =>
  new AppError(403, 'OWNER_PROTECTED', message);

export async function listMembers(workspaceId: string) {
  const members = await Membership.find({ workspaceId })
    .sort({ createdAt: 1 })
    .populate<{ userId: UserDocument | null }>('userId');

  return members.flatMap((m) =>
    m.userId
      ? [
          {
            userId: m.userId._id.toString(),
            name: m.userId.name,
            email: m.userId.email,
            role: m.role,
            assignedPropertyIds:
              m.role === 'owner' || m.role === 'admin'
                ? null
                : m.assignedPropertyIds
                  ? m.assignedPropertyIds.map((id) => id.toString())
                  : null,
          },
        ]
      : [],
  );
}

async function withMembers(
  { workspaceId, actorId, targetId }: MemberAction,
  work: (
    actorRole: Role,
    target: {
      id: Types.ObjectId;
      role: Role;
      assignedPropertyIds: Types.ObjectId[] | null;
    },
    context: {
      billingOwnerId: string;
    },
    session: ClientSession,
  ) => Promise<void>,
): Promise<void> {
  if (!/^[a-f0-9]{24}$/i.test(targetId)) throw notFound();

  await mongoose.connection.transaction(async (session) => {
    const workspace = await Workspace.findOneAndUpdate(
      { _id: workspaceId },
      { $inc: { memberRevision: 1 } },
      { session, returnDocument: 'after' },
    ).select('ownerId createdBy');

    if (!workspace) throw notFound();

    const actor = await Membership.findOne({
      workspaceId,
      userId: actorId,
    }).session(session);
    if (!actor) throw notFound();

    const target = await Membership.findOne({
      workspaceId,
      userId: targetId,
    }).session(session);
    if (!target) throw notFound();

    const billingOwnerId = getWorkspaceOwnerId(workspace).toString();

    await work(
      actor.role,
      {
        id: target._id,
        role: target.role,
        assignedPropertyIds: target.assignedPropertyIds ?? null,
      },
      { billingOwnerId },
      session,
    );
  });
}

async function assertNotLastOwner(
  workspaceId: string,
  session: ClientSession,
): Promise<void> {
  const owners = await Membership.countDocuments({
    workspaceId,
    role: 'owner',
  }).session(session);

  if (owners <= 1) {
    throw new AppError(
      409,
      'LAST_OWNER',
      'Workspace harus memiliki minimal satu Owner',
    );
  }
}

export function changeMemberAccess(
  input: MemberAction & {
    role: Role;
    assignedPropertyIds?: string[] | null | undefined;
  },
) {
  const { workspaceId, actorId, targetId, role, assignedPropertyIds } = input;

  return withMembers(
    input,
    async (actorRole, target, { billingOwnerId }, session) => {
      const canManage =
        actorRole === 'owner' ||
        (actorRole === 'admin' &&
          (target.role === 'staff' || target.role === 'viewer') &&
          (role === 'staff' || role === 'viewer'));

      if (!canManage) throw forbidden();

      if (target.role === 'owner' && role !== 'owner') {
        await assertNotLastOwner(workspaceId, session);
      }

      if (targetId.toLowerCase() === billingOwnerId && role !== target.role) {
        throw ownerProtected(
          'Pemilik utama workspace tidak dapat diubah rolenya',
        );
      }

      const nextPropertyIds: Types.ObjectId[] | null =
        role === 'owner' || role === 'admin'
          ? null
          : assignedPropertyIds === undefined
            ? target.assignedPropertyIds
            : assignedPropertyIds === null
              ? null
              : Array.from(new Set(assignedPropertyIds)).map(
                  (id) => new mongoose.Types.ObjectId(id),
                );

      const prevProps = target.assignedPropertyIds
        ? target.assignedPropertyIds.map((id) => id.toString())
        : null;
      const nextProps = nextPropertyIds
        ? nextPropertyIds.map((id) => id.toString())
        : null;

      if (
        target.role === role &&
        JSON.stringify(prevProps) === JSON.stringify(nextProps)
      ) {
        return;
      }

      await Membership.updateOne(
        { workspaceId, userId: targetId },
        { $set: { role, assignedPropertyIds: nextPropertyIds } },
        { session },
      );

      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'member.access_changed',
          entityType: 'membership',
          entityId: target.id,
          changes: {
            role: { before: target.role, after: role },
            assignedPropertyIds: { before: prevProps, after: nextProps },
          },
          metadata: { targetUserId: targetId },
        },
        session,
      );
    },
  );
}

export function removeMember(input: MemberAction) {
  const { workspaceId, actorId, targetId } = input;

  return withMembers(
    input,
    async (actorRole, target, { billingOwnerId }, session) => {
      const leaving = actorId.toLowerCase() === targetId.toLowerCase();
      const allowed =
        leaving ||
        actorRole === 'owner' ||
        (actorRole === 'admin' &&
          (target.role === 'staff' || target.role === 'viewer'));

      if (!allowed) throw forbidden();
      if (target.role === 'owner') await assertNotLastOwner(workspaceId, session);
      if (targetId.toLowerCase() === billingOwnerId) {
        throw ownerProtected(
          'Pemilik utama workspace tidak dapat dikeluarkan dari workspace',
        );
      }

      await Membership.deleteOne({ workspaceId, userId: targetId }, { session });

      await recordAudit(
        {
          workspaceId,
          actorId,
          action: leaving ? 'member.left' : 'member.removed',
          entityType: 'membership',
          entityId: target.id,
          changes: { role: { before: target.role, after: null } },
          metadata: { targetUserId: targetId },
        },
        session,
      );
    },
  );
}
