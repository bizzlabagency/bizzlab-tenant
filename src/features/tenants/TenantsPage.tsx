import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, ShieldCheck, Upload } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import { ExcelImportModal } from '@/features/reports/ExcelImportModal';
import { createTenantApi, listTenantsApi } from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { formatIdr } from '@/lib/format';
import { paymentStatusTone } from '@/lib/semantic-badges';

export function TenantsPage() {
  const qc = useQueryClient();
  const { active, canOperate, canManageMaster } = useWorkspace();
  const [search, setSearch] = useState('');
  const [accFilter, setAccFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const tenantsQ = useQuery({
    queryKey: ['tenants', active.id, search, accFilter],
    queryFn: () =>
      listTenantsApi(active.id, {
        search: search || undefined,
        accountStatus: accFilter || undefined,
      }),
  });

  const createMut = useMutation({
    mutationFn: () =>
      createTenantApi(active.id, {
        displayName,
        phone: phone || undefined,
        notes: notes || undefined,
      }),
    onSuccess: () => {
      setModalOpen(false);
      setDisplayName('');
      setPhone('');
      setNotes('');
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      pushToast('Penghuni berhasil ditambahkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            Penghuni & Client Ledger
          </h1>
          <p className="text-sm text-muted">
            Direktori Data Umum penghuni & status saldo buku besar lintas
            properti.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageMaster && (
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Import Excel
            </Button>
          )}
          {canOperate && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus size={16} /> Penghuni Baru
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-56">
          <Search
            size={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            placeholder="Cari nama atau nomor HP…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex gap-1.5">
          {(
            [
              ['', 'Semua'],
              ['OUTSTANDING', 'Menunggak'],
              ['CREDIT_BALANCE', 'Credit Balance'],
              ['SETTLED', 'Lunas'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setAccFilter(val)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                accFilter === val
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-border bg-surface text-muted hover:text-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {(tenantsQ.data?.length ?? 0) === 0 ? (
        <EmptyState
          title="Belum ada data penghuni"
          description="Tambahkan penghuni baru untuk mulai mencatat transaksi sewa dan Client Ledger."
        />
      ) : (
        <Card className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-alt/50 text-xs text-muted uppercase">
              <tr>
                <th className="px-5 py-3">Nama Penghuni</th>
                <th className="px-4 py-3">Kontak</th>
                <th className="px-4 py-3">Data Pribadi</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3 text-right">Credit / Deposit</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(tenantsQ.data ?? []).map((t) => (
                <tr key={t.id} className="hover:bg-surface-alt/40">
                  <td className="px-5 py-3.5 font-medium">
                    <Link
                      to={`/tenants/${t.id}`}
                      className="text-text hover:text-primary hover:underline"
                    >
                      {t.displayName}
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 text-muted">{t.phone || '—'}</td>
                  <td className="px-4 py-3.5 text-xs">
                    {t.hasPrivateProfile ? (
                      <span className="inline-flex items-center gap-1 text-success">
                        <ShieldCheck size={14} /> Terisi
                      </span>
                    ) : (
                      <span className="text-muted">Belum diisi</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono font-semibold text-danger tabular-nums">
                    {t.balanceSummary.outstandingBalance > 0
                      ? formatIdr(t.balanceSummary.outstandingBalance)
                      : '—'}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-teal tabular-nums">
                    {t.balanceSummary.creditBalance > 0
                      ? `Cr ${formatIdr(t.balanceSummary.creditBalance)}`
                      : t.balanceSummary.depositHeld > 0
                        ? `Dep ${formatIdr(t.balanceSummary.depositHeld)}`
                        : '—'}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge
                      tone={paymentStatusTone(t.balanceSummary.accountStatus)}
                    >
                      {t.balanceSummary.accountStatus}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal
        open={modalOpen}
        title="Tambah Penghuni Baru (Data Umum)"
        onClose={() => setModalOpen(false)}
      >
        <p className="mb-4 text-xs text-muted">
          Data Pribadi (KTP/NIK) terpisah di PII Vault dan dapat diisi secara
          opsional oleh penghuni lewat tombol <strong>Daftar Pribadi</strong>.
        </p>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
        >
          <TextField
            label="Nama Panggilan / Operasional"
            placeholder="Debby"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <TextField
            label="Nomor HP / WhatsApp"
            placeholder="0812xxxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <TextField
            label="Catatan Operasional"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createMut.isPending}>
              Simpan Penghuni
            </Button>
          </div>
        </form>
      </Modal>

      <ExcelImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
      />
    </div>
  );
}
