import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/SelectField';
import { CategoryBadge } from '@/components/ui/SemanticBadge';
import { pushToast } from '@/components/ui/toast-store';
import { listRoomsApi } from '@/features/properties/api';
import {
  commitExcelImportApi,
  downloadImportTemplateApi,
  previewExcelImportApi,
  type ExcelImportCommitResult,
  type ExcelImportPreviewResult,
} from '@/features/reports/api';
import { listTenantsApi } from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { fileToDataUrl, triggerBlobDownload } from '@/lib/files';
import { formatDate, formatIdr } from '@/lib/format';

export function ExcelImportModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active, properties, activePropertyId } = useWorkspace();
  const [propertyId, setPropertyId] = useState(
    activePropertyId ?? properties[0]?.id ?? '',
  );
  const [defaultRoomId, setDefaultRoomId] = useState('');
  const [defaultTenantId, setDefaultTenantId] = useState('');
  const [mode, setMode] = useState<'AUTO' | 'TRANSACTIONS' | 'LEDGER'>('AUTO');
  const [overpaymentHandling, setOverpaymentHandling] = useState<
    'TIP' | 'CREDIT_BALANCE'
  >('TIP');
  const [filename, setFilename] = useState('');
  const [fileBase64, setFileBase64] = useState('');
  const [preview, setPreview] = useState<ExcelImportPreviewResult | null>(null);
  const [commitResult, setCommitResult] =
    useState<ExcelImportCommitResult | null>(null);

  const effectivePropertyId = propertyId || activePropertyId || properties[0]?.id || '';

  const roomsQ = useQuery({
    queryKey: ['rooms', active.id, effectivePropertyId],
    queryFn: () => listRoomsApi(active.id, effectivePropertyId),
    enabled: open && Boolean(effectivePropertyId),
  });

  const tenantsQ = useQuery({
    queryKey: ['tenants', active.id],
    queryFn: () => listTenantsApi(active.id),
    enabled: open,
  });

  const effectiveRoomId = defaultRoomId || roomsQ.data?.[0]?.id || '';

  const previewMut = useMutation({
    mutationFn: () =>
      previewExcelImportApi(active.id, {
        propertyId: effectivePropertyId,
        defaultRoomId: effectiveRoomId || undefined,
        defaultTenantId: defaultTenantId || undefined,
        mode,
        overpaymentHandling,
        fileBase64,
        filename: filename || undefined,
      }),
    onSuccess: (res) => {
      setPreview(res);
      setCommitResult(null);
      pushToast(
        `Preview siap: ${res.validCount} baris valid (${res.detectedMode})`,
      );
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal membaca file Excel',
        'error',
      ),
  });

  const commitMut = useMutation({
    mutationFn: () =>
      commitExcelImportApi(active.id, {
        propertyId: effectivePropertyId,
        defaultRoomId: effectiveRoomId || undefined,
        defaultTenantId: defaultTenantId || undefined,
        mode,
        overpaymentHandling,
        fileBase64,
        filename: filename || undefined,
      }),
    onSuccess: (res) => {
      setCommitResult(res);
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      void qc.invalidateQueries({ queryKey: ['payments', active.id] });
      void qc.invalidateQueries({ queryKey: ['reports', active.id] });
      void qc.invalidateQueries({ queryKey: ['rooms', active.id] });
      pushToast(
        `Import selesai: ${res.createdRentals} sewa, ${res.createdAddons} add-on, ${res.createdPayments} pembayaran`,
      );
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal menjalankan import',
        'error',
      ),
  });

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      pushToast('Hanya file Excel (.xlsx) yang didukung', 'error');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      pushToast('Ukuran file maksimal 6 MB', 'error');
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setFilename(file.name);
      setFileBase64(dataUrl);
      setPreview(null);
      setCommitResult(null);
    } catch {
      pushToast('Gagal membaca file Excel', 'error');
    }
  };

  const downloadTemplate = async (type: 'transactions' | 'ledger') => {
    try {
      const { blob, filename: fn } = await downloadImportTemplateApi(
        active.id,
        type,
      );
      triggerBlobDownload(blob, fn);
      pushToast(`Template ${fn} berhasil diunduh`);
    } catch {
      pushToast('Gagal mengunduh template', 'error');
    }
  };

  const resetAndClose = () => {
    setFilename('');
    setFileBase64('');
    setPreview(null);
    setCommitResult(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      wide
      title="Import Excel — Transaksi Sewa / Client Ledger (.xlsx)"
      onClose={resetAndClose}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 p-3 text-xs">
          <span className="text-muted">
            Mendukung format <strong>Transaksi Sewa</strong> maupun{' '}
            <strong>Client Ledger</strong> (.xlsx, maks 6 MB).
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => downloadTemplate('transactions')}
            >
              <Download size={13} /> Template Sewa
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => downloadTemplate('ledger')}
            >
              <Download size={13} /> Template Ledger
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField
            label="Properti Tujuan"
            value={effectivePropertyId}
            onChange={(e) => {
              setPropertyId(e.target.value);
              setDefaultRoomId('');
              setPreview(null);
            }}
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Kamar Default (jika kosong di Excel)"
            value={effectiveRoomId}
            onChange={(e) => {
              setDefaultRoomId(e.target.value);
              setPreview(null);
            }}
          >
            {(roomsQ.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.roomCode} — {r.name}
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Penghuni Default (opsional)"
            value={defaultTenantId}
            onChange={(e) => {
              setDefaultTenantId(e.target.value);
              setPreview(null);
            }}
          >
            <option value="">Otomatis dari Excel</option>
            {(tenantsQ.data ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.displayName}
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Format Sheet"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as 'AUTO' | 'TRANSACTIONS' | 'LEDGER');
              setPreview(null);
            }}
          >
            <option value="AUTO">Deteksi Otomatis</option>
            <option value="TRANSACTIONS">Transaksi Sewa</option>
            <option value="LEDGER">Client Ledger</option>
          </SelectField>

          <SelectField
            label="Kelebihan Bayar Default"
            value={overpaymentHandling}
            onChange={(e) => {
              setOverpaymentHandling(e.target.value as 'TIP' | 'CREDIT_BALANCE');
              setPreview(null);
            }}
          >
            <option value="TIP">Lebih Bayar / Tip (Non-Refundable)</option>
            <option value="CREDIT_BALANCE">Simpan sebagai Credit Balance</option>
          </SelectField>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-text">
              File Excel (.xlsx)
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/50 bg-primary-soft/30 px-3 py-2 text-xs font-medium text-primary hover:bg-primary-soft/60">
              <Upload size={14} />
              <span className="truncate">{filename || 'Pilih File .xlsx'}</span>
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => void handleFilePick(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>

        {/* Step 1 Action */}
        {!commitResult && (
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={!fileBase64 || !effectivePropertyId}
              isLoading={previewMut.isPending}
              onClick={() => previewMut.mutate()}
            >
              <FileSpreadsheet size={15} /> 1. Preview & Validasi
            </Button>
            {preview && preview.validCount > 0 && (
              <Button
                isLoading={commitMut.isPending}
                onClick={() => commitMut.mutate()}
              >
                <CheckCircle2 size={15} /> 2. Konfirmasi & Import ({preview.validCount} baris)
              </Button>
            )}
          </div>
        )}

        {/* Preview Panel */}
        {preview && !commitResult && (
          <div className="space-y-3 rounded-xl border border-border bg-surface-alt/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CategoryBadge tone="primary">{preview.detectedMode}</CategoryBadge>
                <span className="text-xs text-muted">
                  Sheet: <strong>{preview.sheetName}</strong> • {preview.validCount} valid,{' '}
                  {preview.errorCount} error, {preview.warningCount} catatan
                </span>
              </div>
              {preview.newTenants.length > 0 && (
                <span className="text-xs text-warning">
                  Penghuni baru otomatis: {preview.newTenants.join(', ')}
                </span>
              )}
            </div>

            <div className="grid gap-2 sm:grid-cols-4 text-xs">
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <span className="text-muted">Sewa ({preview.summary.rentalCount})</span>
                <p className="mt-0.5 font-mono font-semibold">
                  {formatIdr(preview.summary.totalRoomRental)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <span className="text-muted">Add-on ({preview.summary.addonCount})</span>
                <p className="mt-0.5 font-mono font-semibold">
                  {formatIdr(preview.summary.totalAddons)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <span className="text-muted">Bayar ({preview.summary.paymentCount})</span>
                <p className="mt-0.5 font-mono font-semibold text-success">
                  {formatIdr(preview.summary.totalPayments)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <span className="text-muted">Estimasi Net</span>
                <p className="mt-0.5 font-mono font-semibold">
                  {formatIdr(preview.summary.estimatedNetBalance)}
                </p>
              </div>
            </div>

            <div className="max-h-60 overflow-auto rounded-lg border border-border bg-surface">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-border bg-surface-alt text-muted uppercase">
                  <tr>
                    <th className="px-2.5 py-2">Baris</th>
                    <th className="px-2.5 py-2">Tanggal</th>
                    <th className="px-2.5 py-2">Tipe</th>
                    <th className="px-2.5 py-2">Penghuni</th>
                    <th className="px-2.5 py-2">Deskripsi</th>
                    <th className="px-2.5 py-2 text-right">Nominal</th>
                    <th className="px-2.5 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {preview.rows.map((r) => (
                    <tr key={`${r.rowNo}-${r.refCode}-${r.kind}`}>
                      <td className="px-2.5 py-1.5 font-mono text-muted">
                        #{r.rowNo}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        {r.dateIso ? formatDate(r.dateIso) : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 font-semibold">{r.kind}</td>
                      <td className="px-2.5 py-1.5">{r.tenantName || '—'}</td>
                      <td className="px-2.5 py-1.5">{r.description}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                        {formatIdr(r.amount)}
                      </td>
                      <td className="px-2.5 py-1.5">
                        {r.errors.length > 0 ? (
                          <span className="text-danger">{r.errors[0]}</span>
                        ) : r.warnings.length > 0 ? (
                          <span className="text-warning">{r.warnings[0]}</span>
                        ) : (
                          <span className="text-success">OK</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Commit Result */}
        {commitResult && (
          <div className="space-y-3 rounded-xl border border-success/40 bg-success-soft/30 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold text-success">
              <CheckCircle2 size={18} /> Import Excel Berhasil Disimpan
            </div>
            <div className="grid gap-2 text-xs sm:grid-cols-4">
              <div>Sewa dibuat: <strong>{commitResult.createdRentals}</strong></div>
              <div>Add-on dibuat: <strong>{commitResult.createdAddons}</strong></div>
              <div>Pembayaran: <strong>{commitResult.createdPayments}</strong></div>
              <div>Dilewati: <strong>{commitResult.skippedCount}</strong></div>
            </div>
            {commitResult.skipped.length > 0 && (
              <div className="rounded-lg border border-warning/40 bg-surface p-2.5 text-xs">
                <p className="flex items-center gap-1 font-semibold text-warning">
                  <AlertTriangle size={14} /> Baris Dilewati ({commitResult.skippedCount}):
                </p>
                <ul className="mt-1 list-disc pl-4 text-muted">
                  {commitResult.skipped.slice(0, 8).map((s) => (
                    <li key={`${s.rowNo}-${s.refCode}`}>
                      Baris #{s.rowNo} ({s.refCode}): {s.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end">
              <Button onClick={resetAndClose}>Selesai & Tutup</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
