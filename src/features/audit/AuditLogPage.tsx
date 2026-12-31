import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';

import { Card } from '@/components/ui/Card';
import { CategoryBadge } from '@/components/ui/SemanticBadge';
import { listAuditLogsApi } from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { formatDateTime } from '@/lib/format';

export function AuditLogPage() {
  const { active, canViewAudit } = useWorkspace();

  const logsQ = useQuery({
    queryKey: ['audit-logs', active.id],
    queryFn: () => listAuditLogsApi(active.id, 100),
    enabled: canViewAudit,
  });

  if (!canViewAudit) {
    return (
      <Card className="py-12 text-center text-sm text-muted">
        Akses Audit Log hanya tersedia untuk Owner, Admin, dan Viewer.
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
          <ShieldCheck size={22} className="text-primary" />
          Audit Log (Immutable)
        </h1>
        <p className="text-sm text-muted">
          Rekam jejak permanen seluruh mutasi finansial, transaksi sewa, RBAC,
          dan akses Data Pribadi (PII).
        </p>
      </div>

      <Card className="overflow-x-auto p-0 sm:p-0">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-surface-alt/50 uppercase text-muted">
            <tr>
              <th className="px-4 py-3">Waktu</th>
              <th className="px-3 py-3">Aksi</th>
              <th className="px-3 py-3">Entitas</th>
              <th className="px-4 py-3">Detail / Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(logsQ.data ?? []).map((log) => (
              <tr key={log.id} className="hover:bg-surface-alt/30">
                <td className="px-4 py-2.5 whitespace-nowrap text-muted">
                  {formatDateTime(log.createdAt)}
                </td>
                <td className="px-3 py-2.5">
                  <CategoryBadge
                    tone={
                      log.action.startsWith('tenant_pii')
                        ? 'violet'
                        : log.action.includes('reversed')
                          ? 'danger'
                          : 'primary'
                    }
                  >
                    {log.action}
                  </CategoryBadge>
                </td>
                <td className="px-3 py-2.5 font-mono text-muted">
                  {log.entityType}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-body">
                  {JSON.stringify({
                    changes: log.changes,
                    metadata: log.metadata,
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
