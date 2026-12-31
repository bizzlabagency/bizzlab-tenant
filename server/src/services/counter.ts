import type { ClientSession, Types } from 'mongoose';

import { Counter, type CounterScope } from '../models/counter.js';

function formatDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * Menghasilkan kode dokumen atomik harian (mis. PAY-20261224-001, TRX-20261224-001, DEP-20261224-001)
 * di dalam transaksi MongoDB sehingga bebas bentrok saat request bersamaan.
 */
export async function nextDocumentCode(
  workspaceId: string | Types.ObjectId,
  scope: CounterScope,
  date: Date,
  session: ClientSession,
): Promise<string> {
  const dateKey = formatDateKey(date);
  const counter = await Counter.findOneAndUpdate(
    { workspaceId, scope, dateKey },
    { $inc: { seq: 1 } },
    {
      upsert: true,
      returnDocument: 'after',
      session,
    },
  );

  const seqStr = String(counter.seq).padStart(3, '0');
  return `${scope}-${dateKey}-${seqStr}`;
}
