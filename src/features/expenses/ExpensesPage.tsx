import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Paperclip,
  Plus,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/SelectField';
import { CategoryBadge, StatusBadge } from '@/components/ui/SemanticBadge';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import {
  createExpenseApi,
  downloadExpenseProofApi,
  getExpenseSummaryApi,
  listExpensesApi,
  voidExpenseApi,
  type ExpenseCategory,
  type ExpenseItem,
  type ExpenseMethod,
} from '@/features/release2/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { fileToDataUrl, openBlobInNewTab } from '@/lib/files';
import { formatDate, formatIdr } from '@/lib/format';

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  UTILITIES: 'Listrik & Air',
  INTERNET: 'Internet / WiFi',
  RESTOCK_INVENTORY: 'Belanja Stok',
  MAINTENANCE: 'Perbaikan & Perawatan',
  SALARY: 'Gaji Staf',
  SUPPLIES: 'Perlengkapan Kos',
  TAX_LICENSE: 'Pajak & Izin',
  OTHER: 'Lain-lain',
};

export function ExpensesPage() {
  const qc = useQueryClient();
  const { active, properties, activePropertyId, canOperate, canManageMaster } =
    useWorkspace();

  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('RECORDED');
  const [createOpen, setCreateOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<ExpenseItem | null>(null);
  const [voidReason, setVoidReason] = useState('');

  // Form state
  const defaultPropId = activePropertyId ?? properties[0]?.id ?? '';
  const [propId, setPropId] = useState(defaultPropId);
  const [category, setCategory] = useState<ExpenseCategory>('UTILITIES');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<ExpenseMethod>('BANK_TRANSFER');
  const [vendor, setVendor] = useState('');
  const [notes, setNotes] = useState('');
  const [proofBase64, setProofBase64] = useState<string | undefined>(undefined);
  const [proofName, setProofName] = useState('');

  const summaryQ = useQuery({
    queryKey: ['expenses-summary', active.id, activePropertyId],
    queryFn: () => getExpenseSummaryApi(active.id, activePropertyId),
  });

  const expensesQ = useQuery({
    queryKey: [
      'expenses',
      active.id,
      activePropertyId,
      categoryFilter,
      statusFilter,
    ],
    queryFn: () =>
      listExpensesApi(active.id, {
        propertyId: activePropertyId,
        category: categoryFilter || undefined,
        status: statusFilter || undefined,
      }),
  });

  const propMap = new Map(properties.map((p) => [p.id, p]));

  const createMut = useMutation({
    mutationFn: () =>
      createExpenseApi(active.id, {
        propertyId: propId || defaultPropId,
        category,
        description,
        amount: Number(amount) || 0,
        method,
        vendor: vendor || undefined,
        notes: notes || undefined,
        ...(proofBase64 ? { proofFileBase64: proofBase64 } : {}),
      }),
    onSuccess: (res) => {
      setCreateOpen(false);
      setDescription('');
      setAmount('');
      setVendor('');
      setNotes('');
      setProofBase64(undefined);
      setProofName('');
      void qc.invalidateQueries({ queryKey: ['expenses', active.id] });
      void qc.invalidateQueries({ queryKey: ['expenses-summary', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast(`Pengeluaran ${res.expense.expenseCode} berhasil dicatat`);
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal mencatat pengeluaran',
        'error',
      ),
  });

  const voidMut = useMutation({
    mutationFn: () => voidExpenseApi(active.id, voidTarget!.id, voidReason),
    onSuccess: () => {
      setVoidTarget(null);
      setVoidReason('');
      void qc.invalidateQueries({ queryKey: ['expenses', active.id] });
      void qc.invalidateQueries({ queryKey: ['expenses-summary', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast('Pengeluaran berhasil di-void');
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal void pengeluaran',
        'error',
      ),
  });

  if (properties.length === 0) {
    return (
      <EmptyState
        title="Belum ada properti"
        description="Buat properti terlebih dahulu di menu Properti & Kamar untuk mulai mencatat pengeluaran operasional."
      />
    );
  }

  const s = summaryQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            Pengeluaran & Arus Kas (P&L)
          </h1>
          <p className="text-sm text-muted">
            Catat biaya operasional kos, pantau arus kas bersih, dan audit
            pembatalan tanpa hard-delete.
          </p>
        </div>
        {canOperate && (
          <Button
            onClick={() => {
              setPropId(activePropertyId ?? properties[0]?.id ?? '');
              setCreateOpen(true);
            }}
          >
            <Plus size={16} /> Catat Pengeluaran
          </Button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Kas Masuk Bulan Ini</span>
            <Wallet size={16} className="text-success" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-success">
            {s ? formatIdr(s.totalCashIn) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Total pembayaran diterima di periode ini
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Total Pengeluaran</span>
            <TrendingDown size={16} className="text-danger" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-danger">
            {s ? formatIdr(s.totalExpenses) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {s?.expenseCount ?? 0} transaksi pengeluaran aktif
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Arus Kas Bersih (Cash Flow)</span>
            <TrendingUp size={16} className="text-primary" />
          </div>
          <p
            className={`bizzlab-kpi-value mt-2 text-2xl font-bold ${
              (s?.netCashFlow ?? 0) >= 0 ? 'text-primary' : 'text-danger'
            }`}
          >
            {s ? formatIdr(s.netCashFlow) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Kas Masuk − Pengeluaran Operasional
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Laba Operasional (P&L)</span>
            <Receipt size={16} className="text-teal" />
          </div>
          <p
            className={`bizzlab-kpi-value mt-2 text-2xl font-bold ${
              (s?.netOperatingProfit ?? 0) >= 0 ? 'text-teal' : 'text-danger'
            }`}
          >
            {s ? formatIdr(s.netOperatingProfit) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Pendapatan Diakui ({formatIdr(s?.recognizedRevenue ?? 0)}) − Biaya
          </p>
        </Card>
      </div>

      {/* Category Breakdown */}
      {s && s.totalExpenses > 0 && (
        <Card>
          <h2 className="font-display text-sm font-semibold">
            Komposisi Pengeluaran Bulan Ini
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.entries(CATEGORY_LABELS) as Array<[ExpenseCategory, string]>)
              .filter(([k]) => (s.byCategory[k] ?? 0) > 0)
              .map(([key, label]) => {
                const val = s.byCategory[key] ?? 0;
                const pct = Math.round((val / s.totalExpenses) * 100);
                return (
                  <div
                    key={key}
                    className="rounded-lg border border-border bg-surface-alt/40 p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-text">{label}</span>
                      <span className="text-muted">{pct}%</span>
                    </div>
                    <p className="mt-1 font-mono text-sm font-semibold text-text tabular-nums">
                      {formatIdr(val)}
                    </p>
                  </div>
                );
              })}
          </div>
        </Card>
      )}

      {/* Filter & Ledger Table */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold">
            Buku Pengeluaran ({expensesQ.data?.length ?? 0})
          </h2>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter Kategori"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-text focus:border-primary focus:outline-none"
            >
              <option value="">Semua Kategori</option>
              {(Object.entries(CATEGORY_LABELS) as Array<[ExpenseCategory, string]>).map(
                ([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ),
              )}
            </select>

            <select
              aria-label="Filter Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-text focus:border-primary focus:outline-none"
            >
              <option value="RECORDED">Aktif (Recorded)</option>
              <option value="VOIDED">Dibatalkan (Voided)</option>
              <option value="">Semua Status</option>
            </select>
          </div>
        </div>

        {(expensesQ.data?.length ?? 0) === 0 ? (
          <p className="py-12 text-center text-sm text-muted">
            Belum ada catatan pengeluaran sesuai filter.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs text-muted uppercase">
                <tr>
                  <th className="py-2 pr-3">Kode & Tanggal</th>
                  <th className="py-2 pr-3">Kategori</th>
                  <th className="py-2 pr-3">Deskripsi & Vendor</th>
                  <th className="py-2 pr-3">Metode</th>
                  <th className="py-2 pr-3 text-right">Nominal</th>
                  <th className="py-2 pr-3">Status</th>
                  {canManageMaster && <th className="py-2 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {expensesQ.data!.map((exp) => (
                  <tr
                    key={exp.id}
                    className={exp.status === 'VOIDED' ? 'opacity-60' : ''}
                  >
                    <td className="py-3 pr-3 align-top">
                      <p className="font-mono text-xs font-semibold text-text">
                        {exp.expenseCode}
                      </p>
                      <p className="text-xs text-muted">
                        {formatDate(exp.expenseDate)}
                      </p>
                      <p className="text-[11px] text-muted">
                        {propMap.get(exp.propertyId)?.code ?? ''}
                      </p>
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <CategoryBadge tone="primary">
                        {CATEGORY_LABELS[exp.category]}
                      </CategoryBadge>
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <p className="font-medium text-text">{exp.description}</p>
                      {exp.vendor && (
                        <p className="text-xs text-muted">Vendor: {exp.vendor}</p>
                      )}
                      {exp.voidReason && (
                        <p className="mt-0.5 text-xs text-danger">
                          Alasan void: {exp.voidReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-3 align-top text-xs text-muted">
                      {exp.method}
                    </td>
                    <td className="py-3 pr-3 align-top text-right font-mono font-semibold text-danger tabular-nums">
                      {formatIdr(exp.amount)}
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge
                          tone={exp.status === 'RECORDED' ? 'success' : 'neutral'}
                        >
                          {exp.status}
                        </StatusBadge>
                        {exp.hasProof && (
                          <button
                            type="button"
                            title="Lihat Nota / Bukti"
                            onClick={async () => {
                              try {
                                const { blob } = await downloadExpenseProofApi(
                                  active.id,
                                  exp.id,
                                );
                                openBlobInNewTab(blob);
                              } catch {
                                pushToast('Gagal membuka bukti nota', 'error');
                              }
                            }}
                            className="rounded p-1 text-primary hover:bg-primary-soft/50"
                          >
                            <Paperclip size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                    {canManageMaster && (
                      <td className="py-3 align-top text-right">
                        {exp.status === 'RECORDED' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setVoidTarget(exp)}
                          >
                            <Ban size={13} /> Void
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal Catat Pengeluaran */}
      <Modal
        open={createOpen}
        title="Catat Pengeluaran Operasional"
        onClose={() => setCreateOpen(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
        >
          <SelectField
            label="Properti"
            required
            value={propId}
            onChange={(e) => setPropId(e.target.value)}
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </SelectField>

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Kategori"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            >
              {(Object.entries(CATEGORY_LABELS) as Array<[ExpenseCategory, string]>).map(
                ([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ),
              )}
            </SelectField>

            <SelectField
              label="Metode Pembayaran"
              value={method}
              onChange={(e) => setMethod(e.target.value as ExpenseMethod)}
            >
              <option value="CASH">Cash / Tunai</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="QRIS">QRIS</option>
              <option value="OTHER">Lainnya</option>
            </SelectField>
          </div>

          <TextField
            label="Deskripsi Pengeluaran"
            placeholder="Contoh: Token listrik lantai 1 / Perbaikan AC kamar K001"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Nominal (IDR)"
              type="number"
              min={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <TextField
              label="Vendor / Penerima (Opsional)"
              placeholder="PLN / Teknisi / Toko"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
            />
          </div>

          <TextField
            label="Catatan (Opsional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div className="rounded-xl border border-dashed border-border bg-surface-alt/30 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-text">
                  Nota / Bukti Bayar{' '}
                  <span className="font-normal text-muted">(Opsional)</span>
                </p>
                <p className="text-muted">JPG, PNG, WEBP, atau PDF (maks 5 MB)</p>
              </div>
              <div className="flex items-center gap-2">
                {proofName ? (
                  <>
                    <span className="max-w-36 truncate font-medium text-primary">
                      {proofName}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      type="button"
                      onClick={() => {
                        setProofBase64(undefined);
                        setProofName('');
                      }}
                    >
                      Hapus
                    </Button>
                  </>
                ) : (
                  <label className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 font-medium text-text hover:bg-surface-alt">
                    Pilih File
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 5 * 1024 * 1024) {
                          pushToast('Ukuran file maksimal 5 MB', 'error');
                          return;
                        }
                        try {
                          setProofBase64(await fileToDataUrl(file));
                          setProofName(file.name);
                        } catch {
                          pushToast('Gagal membaca file', 'error');
                        }
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createMut.isPending}>
              Simpan Pengeluaran
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Void Pengeluaran */}
      <Modal
        open={Boolean(voidTarget)}
        title={`Batalkan (Void) ${voidTarget?.expenseCode ?? ''}`}
        onClose={() => setVoidTarget(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            voidMut.mutate();
          }}
        >
          <p className="text-sm text-body">
            Catatan pengeluaran tetap tersimpan di jejak audit dengan status{' '}
            <strong>VOIDED</strong> dan tidak lagi dihitung ke total pengeluaran.
          </p>
          <TextField
            label="Alasan Pembatalan"
            placeholder="Contoh: Salah nominal / duplikat input"
            required
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setVoidTarget(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              type="submit"
              isLoading={voidMut.isPending}
            >
              Konfirmasi Void
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
