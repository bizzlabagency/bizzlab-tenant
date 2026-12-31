import mongoose, { type ClientSession, type Types } from 'mongoose';

import { AuditLog, type AuditChange } from '../models/audit-log.js';

// Redaksi berlapis untuk rahasia kredensial DAN data pribadi (PII) sensitif.
const SENSITIVE =
  /password|token|secret|cookie|authorization|hash|nik|idnumber|ktp|identitynumber|emergencycontact|encrypted|fulllegalname|addressenc/i;

function clean(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof mongoose.Types.ObjectId) return value.toString();
  if (Array.isArray(value)) return value.map(clean);

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SENSITIVE.test(key))
      .map(([key, item]) => [key, clean(item)]),
  );
}

export function diffChanges<T extends object>(
  before: T | null,
  after: T | null,
  fields: ReadonlyArray<keyof T & string>,
): Record<string, AuditChange> {
  const changes: Record<string, AuditChange> = {};

  for (const field of fields) {
    if (SENSITIVE.test(field)) continue;

    const from = clean(before?.[field]);
    const to = clean(after?.[field]);

    if (JSON.stringify(from) !== JSON.stringify(to)) {
      changes[field] = { before: from, after: to };
    }
  }

  return changes;
}

export interface AuditEvent {
  workspaceId: string | Types.ObjectId;
  actorId: string | Types.ObjectId | null;
  action: `${string}.${string}`;
  entityType: string;
  entityId: string | Types.ObjectId;
  changes?: Record<string, AuditChange>;
  metadata?: Record<string, unknown>;
}

// session wajib: audit log dan perubahan bisnis harus commit atau rollback bersama.
export async function recordAudit(
  event: AuditEvent,
  session: ClientSession,
): Promise<void> {
  if (!session.inTransaction()) {
    throw new Error('recordAudit harus dipanggil di dalam transaksi');
  }

  await AuditLog.create(
    [
      {
        ...event,
        changes: clean(event.changes ?? {}) as Record<string, AuditChange>,
        metadata: clean(event.metadata ?? {}) as Record<string, unknown>,
      },
    ],
    { session },
  );
}
