import type { ClientSession, Types } from 'mongoose';

import { Workspace } from '../models/workspace.js';

export async function lockWorkspace(
  workspaceId: string | Types.ObjectId,
  session: ClientSession,
): Promise<void> {
  await Workspace.updateOne(
    { _id: workspaceId },
    { $inc: { memberRevision: 1 } },
    { session },
  );
}
