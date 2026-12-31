import type { RequestHandler } from 'express';

import { Membership, type Role } from '../models/membership.js';
import { AppError } from '../utils/app-error.js';

export interface WorkspaceContext {
  id: string;
  role: Role;
  /** null berarti akses ke semua properti dalam workspace (wajib untuk owner & admin). */
  assignedPropertyIds: string[] | null;
}

declare global {
  namespace Express {
    interface Request {
      workspace?: WorkspaceContext;
    }
  }
}

const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

// Dipasang setelah authenticate().
// Workspace tidak ada dan bukan anggota sama-sama dibalas 404 agar tidak membocorkan eksistensi workspace lain.
export const requireWorkspace: RequestHandler = async (req, _res, next) => {
  const { workspaceId } = req.params;

  if (typeof workspaceId !== 'string' || !/^[a-f0-9]{24}$/i.test(workspaceId)) {
    throw notFound();
  }

  const membership = await Membership.findOne({
    workspaceId,
    userId: req.user!.id,
  });

  if (!membership) throw notFound();

  const isPrivileged = membership.role === 'owner' || membership.role === 'admin';
  const assignedPropertyIds = isPrivileged
    ? null
    : membership.assignedPropertyIds
      ? membership.assignedPropertyIds.map((id) => id.toString())
      : null;

  req.workspace = {
    id: workspaceId,
    role: membership.role,
    assignedPropertyIds,
  };

  next();
};

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.workspace || !roles.includes(req.workspace.role)) {
      throw new AppError(403, 'FORBIDDEN', 'Anda tidak punya akses');
    }

    next();
  };

export function hasPropertyAccess(
  workspace: WorkspaceContext,
  propertyId: string,
): boolean {
  if (workspace.assignedPropertyIds === null) return true;
  return workspace.assignedPropertyIds.includes(propertyId);
}

export function assertPropertyAccess(
  workspace: WorkspaceContext,
  propertyId: string,
): void {
  if (!hasPropertyAccess(workspace, propertyId)) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak punya akses ke properti ini');
  }
}
