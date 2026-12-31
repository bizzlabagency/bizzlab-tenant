import type { RequestHandler } from 'express';
import mongoose from 'mongoose';

import { Property } from '../models/property.js';
import { AppError } from '../utils/app-error.js';
import { assertPropertyAccess, type WorkspaceContext } from './workspace.js';

declare global {
  namespace Express {
    interface Request {
      propertyId?: string;
    }
  }
}

const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

/**
 * Memastikan :propertyId valid, berada di dalam req.workspace.id (bila tidak -> 404),
 * dan user memiliki izin akses properti tersebut berdasarkan assignedPropertyIds (bila tidak -> 403).
 */
export const requirePropertyScope: RequestHandler = async (req, _res, next) => {
  const { propertyId } = req.params;

  if (typeof propertyId !== 'string' || !/^[a-f0-9]{24}$/i.test(propertyId)) {
    throw notFound();
  }

  const workspace = req.workspace;
  if (!workspace) {
    throw notFound();
  }

  const exists = await Property.exists({
    _id: propertyId,
    workspaceId: workspace.id,
  });

  if (!exists) {
    throw notFound();
  }

  assertPropertyAccess(workspace, propertyId);

  req.propertyId = propertyId;
  next();
};

export function scopedPropertyFilter(workspace: WorkspaceContext) {
  if (workspace.assignedPropertyIds === null) {
    return { workspaceId: workspace.id };
  }

  return {
    workspaceId: workspace.id,
    _id: mongoose.trusted({
      $in: workspace.assignedPropertyIds.map((id) => new mongoose.Types.ObjectId(id)),
    }),
  };
}
