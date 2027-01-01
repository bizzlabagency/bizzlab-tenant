import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, Search, Shield } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { pushToast } from '@/components/ui/toast-store';
import { currentUserQuery } from '@/features/auth/api';
import {
  listAdminAccountsApi,
  updateAdminAccountPlanApi,
  type AdminAccountRow,
} from '@/features/billing/api';
import { ApiError } from '@/lib/api/errors';
import { formatDate } from '@/lib/format';

export function SuperAdminPlansPage() {
  const qc = useQueryClient();
  const { data: user } = useQuery(currentUserQuery);
  const [search, setSearch] = useState('');

  const accountsQ = useQuery({
    queryKey: ['admin-accounts', search],
    queryFn: () => listAdminAccountsApi(search),
    enabled: Boolean(user?.isSuperAdmin),
  });

  const planMut = useMutation({
    mutationFn: (vars: {
      userId: string;
      plan: 'free' | 'pro';
      durationDays?: number;
      note?: string;
    }) =>
      updateAdminAccountPlanApi(vars.userId, {
        plan: vars.plan,
        durationDays: vars.durationDays,
        note: vars.note,
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['admin-accounts'] });
      void qc.invalidateQueries({ queryKey: currentUserQuery.queryKey });
      void qc.invalidateQueries({ queryKey: ['billing'] });
      pushToast(
        `Paket ${res.account.email} diubah ke ${res.account.plan.toUpperCase()}`,
      );
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal memperbarui paket',
        'error',
      ),
  });

  if (!user?.isSuperAdmin) {
    return (
      <EmptyState
        title="Akses Khusus Super-Admin BizzLab"
        description="Halaman manajemen paket langganan akun hanya dapat diakses oleh Super-Admin yang terdaftar."
      />
    );
  }

  const accounts: AdminAccountRow[] = accountsQ.data?.accounts ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
            <Shield size={22} className="text-primary" />
            Super-Admin BizzLab — Manajemen Paket Akun
          </h1>
          <p className="text-sm text-muted">
            Aktifkan atau perpanjang <strong>Pro Plan (Rp 199.000/bln/akun)</strong>{' '}
            atau turunkan ke <strong>Free Permanent</strong> secara instan
            dengan jejak Audit Log.
          </p>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search
          size={15}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          placeholder="Cari email atau nama akun…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-10 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-sm focus:border-primary focus:outline-none"
        />
      </div>

      <Card className="overflow-x-auto p-0 sm:p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-surface-alt/50 text-xs text-muted uppercase">
            <tr>
              <th className="px-5 py-3">Akun</th>
              <th className="px-4 py-3">Paket Aktif</th>
              <th className="px-4 py-3">Berlaku Hingga</th>
              <th className="px-4 py-3 text-right">Penggunaan</th>
              <th className="px-5 py-3 text-right">Aksi Cepat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {accounts.map((acc) => (
              <tr key={acc.id} className="hover:bg-surface-alt/40">
                <td className="px-5 py-3.5">
                  <p className="font-medium text-text">{acc.name}</p>
                  <p className="font-mono text-xs text-muted">{acc.email}</p>
                </td>
                <td className="px-4 py-3.5">
                  <StatusBadge tone={acc.plan === 'pro' ? 'primary' : 'neutral'}>
                    {acc.plan.toUpperCase()}
                  </StatusBadge>
                  <span className="ml-2 text-xs text-muted">
                    Tema: {acc.theme}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-xs text-muted">
                  {acc.plan === 'pro'
                    ? acc.planExpiresAt
                      ? formatDate(acc.planExpiresAt)
                      : 'Permanent'
                    : 'Free Permanent'}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-xs text-muted">
                  {acc.ownedWorkspaces} ws • {acc.totalProperties} prop •{' '}
                  {acc.totalActiveRooms} kamar
                </td>
                <td className="px-5 py-3.5 text-right">
                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                    <Button
                      size="sm"
                      disabled={planMut.isPending}
                      onClick={() =>
                        planMut.mutate({
                          userId: acc.id,
                          plan: 'pro',
                          durationDays: 30,
                          note: 'Aktivasi / perpanjang Pro 30 hari',
                        })
                      }
                    >
                      <Crown size={13} /> +30 Hari Pro
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={planMut.isPending}
                      onClick={() =>
                        planMut.mutate({
                          userId: acc.id,
                          plan: 'pro',
                          durationDays: 365,
                          note: 'Aktivasi Pro 1 tahun',
                        })
                      }
                    >
                      +1 Tahun
                    </Button>
                    {acc.plan === 'pro' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={planMut.isPending}
                        onClick={() =>
                          planMut.mutate({
                            userId: acc.id,
                            plan: 'free',
                            note: 'Downgrade ke Free Permanent',
                          })
                        }
                      >
                        Set Free
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="py-10 text-center text-sm text-muted"
                >
                  Tidak ada akun yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
