import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  MessageCircle,
  Printer,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField } from '@/components/ui/SelectField';
import { CategoryBadge, StatusBadge } from '@/components/ui/SemanticBadge';
import { pushToast } from '@/components/ui/toast-store';
import {
  AddonPosDrawer,
  DepositModal,
  RecordPaymentModal,
  ReverseEntryModal,
} from '@/features/ledger/LedgerModals';
import { listRentalsApi } from '@/features/rentals/api';
import {
  createRegistrationLinkApi,
  downloadIdDocumentApi,
  downloadPaymentReceiptPdfApi,
  downloadRentalInvoicePdfApi,
  downloadTenantExcelApi,
  downloadTenantStatementPdfApi,
  getPrivateProfileApi,
  getRegistrationLinkStatusApi,
  getTenantLedgerApi,
  getTenantStatementApi,
  listTenantDepositsApi,
  revokeRegistrationLinkApi,
  type PrivateProfileItem,
} from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { triggerBlobDownload } from '@/lib/files';
import { formatDate, formatDateTime, formatIdr } from '@/lib/format';
import { bookingStatusTone, paymentStatusTone } from '@/lib/semantic-badges';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

type TabId = 'ledger' | 'rentals' | 'pii';

export function TenantDetailPage() {
  const { tenantId = '' } = useParams();
  const qc = useQueryClient();
  const {
    active,
    properties,
    activePropertyId,
    canOperate,
    canManageMaster,
    canViewPii,
  } = useWorkspace();

  const [tab, setTab] = useState<TabId>('ledger');
  const [posOpen, setPosOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [depOpen, setDepOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<{
    id: string;
    description: string;
  } | null>(null);

  // PII Vault state (explicit reveal -> triggers AuditLog on backend)
  const [linkPropertyId, setLinkPropertyId] = useState(
    activePropertyId ?? properties[0]?.id ?? '',
  );
  const [generatedLink, setGeneratedLink] = useState('');
  const [revealedPii, setRevealedPii] = useState<PrivateProfileItem | null | undefined>(
    undefined,
  );

  const ledgerQ = useQuery({
    queryKey: ['ledger', active.id, tenantId],
    queryFn: () => getTenantLedgerApi(active.id, tenantId),
    enabled: Boolean(tenantId),
  });

  const rentalsQ = useQuery({
    queryKey: ['rentals', active.id, 'tenant', tenantId],
    queryFn: () => listRentalsApi(active.id, { tenantId }),
    enabled: Boolean(tenantId) && tab === 'rentals',
  });

  const depositsQ = useQuery({
    queryKey: ['deposits', active.id, tenantId],
    queryFn: () => listTenantDepositsApi(active.id, tenantId),
    enabled: Boolean(tenantId),
  });

  const regStatusQ = useQuery({
    queryKey: ['reg-link', active.id, tenantId],
    queryFn: () => getRegistrationLinkStatusApi(active.id, tenantId),
    enabled: Boolean(tenantId) && tab === 'pii' && canOperate,
  });

  const createLinkMut = useMutation({
    mutationFn: () =>
      createRegistrationLinkApi(active.id, tenantId, linkPropertyId),
    onSuccess: (res) => {
      setGeneratedLink(res.link);
      void qc.invalidateQueries({ queryKey: ['reg-link', active.id, tenantId] });
      pushToast('Link Daftar Pribadi (Single-Use 24 jam) berhasil dibuat');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const revokeLinkMut = useMutation({
    mutationFn: () => revokeRegistrationLinkApi(active.id, tenantId),
    onSuccess: () => {
      setGeneratedLink('');
      void qc.invalidateQueries({ queryKey: ['reg-link', active.id, tenantId] });
      pushToast('Link Daftar Pribadi dicabut');
    },
  });

  const revealPiiMut = useMutation({
    mutationFn: () => getPrivateProfileApi(active.id, tenantId),
    onSuccess: (res) => {
      setRevealedPii(res.privateProfile);
      pushToast('Data Pribadi dibuka (akses dicatat di Audit Log)', 'info');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Akses ditolak', 'error'),
  });

  const copyWaSummary = async () => {
    try {
      const stmt = await getTenantStatementApi(active.id, tenantId);
      await navigator.clipboard.writeText(stmt.whatsappSummary);
      pushToast('Ringkasan tagihan WhatsApp disalin ke clipboard');
    } catch {
      pushToast('Gagal menyalin ringkasan', 'error');
    }
  };

  const openWaDirect = async () => {
    try {
      const stmt = await getTenantStatementApi(active.id, tenantId);
      const url = buildWhatsAppUrl(tenant?.phone, stmt.whatsappSummary);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      pushToast('Gagal menyiapkan pesan WhatsApp', 'error');
    }
  };

  const downloadLedgerExcel = async () => {
    try {
      const { blob, filename } = await downloadTenantExcelApi(
        active.id,
        tenantId,
      );
      triggerBlobDownload(blob, filename);
      pushToast(`Client Ledger Excel ${filename} berhasil diunduh`);
    } catch {
      pushToast('Gagal mengunduh Excel Client Ledger', 'error');
    }
  };

  const downloadStatementPdf = async () => {
    try {
      const { blob, filename } = await downloadTenantStatementPdfApi(
        active.id,
        tenantId,
      );
      triggerBlobDownload(blob, filename);
      pushToast(`Invoice / Statement PDF ${filename} berhasil diunduh`);
    } catch {
      pushToast('Gagal mengunduh Statement PDF', 'error');
    }
  };

  const downloadRentalInvoicePdf = async (rentalId: string) => {
    try {
      const { blob, filename } = await downloadRentalInvoicePdfApi(
        active.id,
        rentalId,
      );
      triggerBlobDownload(blob, filename);
      pushToast(`Invoice ${filename} berhasil diunduh`);
    } catch {
      pushToast('Gagal mengunduh Invoice PDF', 'error');
    }
  };

  const downloadReceiptPdf = async (paymentId: string) => {
    try {
      const { blob, filename } = await downloadPaymentReceiptPdfApi(
        active.id,
        paymentId,
      );
      triggerBlobDownload(blob, filename);
      pushToast(`Kwitansi ${filename} berhasil diunduh`);
    } catch {
      pushToast('Gagal mengunduh Kwitansi PDF', 'error');
    }
  };

  const downloadKtp = async () => {
    try {
      const { blob, filename } = await downloadIdDocumentApi(
        active.id,
        tenantId,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Dokumen KTP diunduh (akses dicatat di Audit Log)', 'info');
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Gagal unduh', 'error');
    }
  };

  const tenant = ledgerQ.data?.tenant;
  const entries = ledgerQ.data?.entries ?? [];
  const openCharges = ledgerQ.data?.openCharges ?? [];

  if (ledgerQ.isPending) {
    return <p className="py-12 text-center text-sm text-muted">Memuat ledger…</p>;
  }

  if (!tenant) {
    return <p className="py-12 text-center text-sm text-danger">Penghuni tidak ditemukan.</p>;
  }

  const s = tenant.balanceSummary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/tenants"
            className="rounded-lg border border-border p-2 text-muted hover:bg-surface-alt hover:text-text"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold">
                {tenant.displayName}
              </h1>
              <StatusBadge tone={paymentStatusTone(s.accountStatus)}>
                {s.accountStatus}
              </StatusBadge>
            </div>
            <p className="text-xs text-muted">
              {tenant.phone || 'Tanpa No. HP'} {tenant.notes ? `• ${tenant.notes}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {canOperate && (
            <>
              <Button onClick={() => setPayOpen(true)}>
                <Wallet size={15} /> Catat Bayar (FIFO)
              </Button>
              <Button variant="secondary" onClick={() => setPosOpen(true)}>
                <ShoppingBag size={15} /> + Jajanan / Add-on
              </Button>
              <Button variant="secondary" onClick={() => setDepOpen(true)}>
                Deposit
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={() => void copyWaSummary()}>
            <Copy size={15} /> Copy WA
          </Button>
          <Button variant="secondary" onClick={() => void openWaDirect()}>
            <MessageCircle size={15} /> Kirim WA
          </Button>
          <Button variant="secondary" onClick={() => void downloadLedgerExcel()}>
            <FileSpreadsheet size={15} /> Export Excel
          </Button>
          <Button variant="secondary" onClick={() => void downloadStatementPdf()}>
            <FileText size={15} /> Invoice PDF
          </Button>
          <Link to={`/print/statement/${tenant.id}`}>
            <Button variant="secondary">
              <Printer size={15} /> Cetak
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Strip — Evolusi Modern Ringkasan Excel Kos Himeka */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Card className="p-4 sm:p-4">
          <p className="text-[11px] font-medium text-muted uppercase">Sewa Kamar</p>
          <p className="bizzlab-kpi-value mt-1 text-base font-bold">
            {formatIdr(s.totalRoomRental)}
          </p>
        </Card>
        <Card className="p-4 sm:p-4">
          <p className="text-[11px] font-medium text-muted uppercase">Add-on / Jajan</p>
          <p className="bizzlab-kpi-value mt-1 text-base font-bold">
            {formatIdr(s.totalAddons)}
          </p>
        </Card>
        <Card className="p-4 sm:p-4">
          <p className="text-[11px] font-medium text-muted uppercase">Total Bayar</p>
          <p className="bizzlab-kpi-value mt-1 text-base font-bold text-success">
            {formatIdr(s.totalPayments)}
          </p>
        </Card>
        <Card className="p-4 sm:p-4">
          <p className="text-[11px] font-medium text-muted uppercase">Deposit Ditahan</p>
          <p className="bizzlab-kpi-value mt-1 text-base font-bold text-info">
            {formatIdr(s.depositHeld)}
          </p>
        </Card>
        <Card className="p-4 sm:p-4">
          <p className="text-[11px] font-medium text-muted uppercase">Credit Balance</p>
          <p className="bizzlab-kpi-value mt-1 text-base font-bold text-teal">
            {formatIdr(s.creditBalance)}
          </p>
        </Card>
        <Card className="border-danger-border/60 p-4 sm:p-4">
          <p className="text-[11px] font-medium text-muted uppercase">Outstanding</p>
          <p className="bizzlab-kpi-value mt-1 text-base font-bold text-danger">
            {formatIdr(s.outstandingBalance)}
          </p>
        </Card>
      </div>

      {/* 3-Tab Navigation */}
      <div className="flex gap-1 border-b border-border">
        {(
          [
            ['ledger', `Client Ledger (${entries.length})`],
            ['rentals', 'Riwayat Sewa'],
            ['pii', 'Data Pribadi (PII Vault)'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted hover:text-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: IMMUTABLE CLIENT LEDGER */}
      {tab === 'ledger' && (
        <Card className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-alt/50 text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-3 py-3">Tanggal</th>
                <th className="px-3 py-3">Kategori</th>
                <th className="px-3 py-3">Deskripsi & Rincian</th>
                <th className="px-3 py-3 text-right">Debit (+)</th>
                <th className="px-3 py-3 text-right">Credit (−)</th>
                <th className="px-3 py-3 text-right">Running Balance</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {entries.map((e) => (
                <tr key={e.id} className="hover:bg-surface-alt/30">
                  <td className="px-4 py-3 font-mono text-xs text-muted">
                    {e.sequenceNo}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap text-xs text-muted">
                    {formatDate(e.entryDate)}
                  </td>
                  <td className="px-3 py-3">
                    <CategoryBadge
                      tone={
                        e.entryType === 'PAYMENT'
                          ? 'success'
                          : e.entryType === 'REVERSAL'
                            ? 'neutral'
                            : e.entryType === 'OVERPAYMENT_TIP'
                              ? 'violet'
                              : 'primary'
                      }
                    >
                      {e.category}
                    </CategoryBadge>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-text">{e.description}</p>
                    {e.lineItems.length > 0 && (
                      <p className="mt-0.5 text-xs text-muted">
                        {e.lineItems
                          .map(
                            (li) =>
                              `${li.nameSnapshot} ×${li.qty} (${formatIdr(li.subtotal)})`,
                          )
                          .join(' • ')}
                      </p>
                    )}
                    {e.notes && (
                      <p className="mt-0.5 text-xs italic text-muted">{e.notes}</p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {e.direction === 'DEBIT' ? formatIdr(e.amount) : '—'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-success tabular-nums">
                    {e.direction === 'CREDIT' ? formatIdr(e.amount) : '—'}
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono font-semibold tabular-nums ${
                      e.runningBalanceAfter > 0
                        ? 'text-danger'
                        : e.runningBalanceAfter < 0
                          ? 'text-teal'
                          : 'text-success'
                    }`}
                  >
                    {formatIdr(e.runningBalanceAfter)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {e.paymentId && e.entryType === 'PAYMENT' && (
                        <>
                          <button
                            type="button"
                            title="Unduh Kwitansi PDF"
                            onClick={() => void downloadReceiptPdf(e.paymentId!)}
                            className="rounded p-1 text-muted hover:bg-surface-alt hover:text-primary"
                          >
                            <FileText size={14} />
                          </button>
                          <Link
                            to={`/print/receipt/${e.paymentId}`}
                            title="Cetak Kwitansi"
                            className="rounded p-1 text-muted hover:bg-surface-alt hover:text-primary"
                          >
                            <Printer size={14} />
                          </Link>
                        </>
                      )}
                      {canManageMaster && e.entryType !== 'REVERSAL' && (
                        <button
                          type="button"
                          title="Void / Reversal"
                          onClick={() =>
                            setReverseTarget({
                              id: e.id,
                              description: e.description,
                            })
                          }
                          className="rounded p-1 text-muted hover:bg-danger-soft hover:text-danger"
                        >
                          <RotateCcw size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {entries.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 text-center text-sm text-muted"
                  >
                    Belum ada mutasi keuangan di Client Ledger ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {(depositsQ.data?.deposits.length ?? 0) > 0 && (
            <div className="border-t border-border bg-surface-alt/30 p-4">
              <p className="text-xs font-semibold tracking-wider text-muted uppercase">
                Riwayat Security Deposit ({depositsQ.data!.deposits.length})
              </p>
              <div className="mt-2 space-y-1 text-xs">
                {depositsQ.data!.deposits.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      <span className="font-mono font-semibold">
                        {d.depositCode}
                      </span>{' '}
                      • {d.eventType} ({formatDate(d.eventDate)}) {d.notes}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatIdr(d.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* TAB 2: RIWAYAT SEWA */}
      {tab === 'rentals' && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted uppercase">
              <tr>
                <th className="pb-2 pr-3">Kode</th>
                <th className="pb-2 pr-3">Periode</th>
                <th className="pb-2 pr-3">Segmen</th>
                <th className="pb-2 pr-3 text-right">Tagihan</th>
                <th className="pb-2 pr-3">Bayar</th>
                <th className="pb-2 pr-3">Status</th>
                <th className="pb-2 text-right">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(rentalsQ.data ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="py-3 pr-3 font-mono text-xs font-semibold text-primary">
                    {r.transactionCode}
                  </td>
                  <td className="py-3 pr-3 text-xs text-muted">
                    {formatDateTime(r.checkInAt)} → {formatDateTime(r.checkOutAt)}
                  </td>
                  <td className="py-3 pr-3 text-xs">
                    {r.segments.map((sg) => sg.ratePlanNameSnapshot).join(' → ')}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums">
                    {formatIdr(r.billingSummary.totalBilled)}
                  </td>
                  <td className="py-3 pr-3">
                    <StatusBadge
                      tone={paymentStatusTone(r.billingSummary.paymentStatus)}
                    >
                      {r.billingSummary.paymentStatus}
                    </StatusBadge>
                  </td>
                  <td className="py-3 pr-3">
                    <StatusBadge tone={bookingStatusTone(r.bookingStatus)}>
                      {r.bookingStatus}
                    </StatusBadge>
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void downloadRentalInvoicePdf(r.id)}
                    >
                      <FileText size={13} /> PDF
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* TAB 3: DATA PRIBADI (PII VAULT) & TOMBOL DAFTAR PRIBADI */}
      {tab === 'pii' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold">
              <UserCheck size={18} className="text-primary" />
              Tombol &ldquo;Daftar Pribadi&rdquo; (Opsional oleh Tenant)
            </h2>
            <p className="mt-1 text-xs text-muted">
              Buat tautan aman <strong>sekali pakai (Single-Use, 24 jam)</strong>{' '}
              agar penghuni dapat mengisi sendiri Data Pribadi (KTP/NIK) secara
              opsional dari HP mereka tanpa akun login.
            </p>

            <div className="mt-4 rounded-lg border border-border bg-surface-alt/50 p-3 text-xs">
              <p>
                Status Data Pribadi:{' '}
                <strong
                  className={
                    tenant.hasPrivateProfile ? 'text-success' : 'text-muted'
                  }
                >
                  {tenant.hasPrivateProfile
                    ? 'Sudah Terisi & Terenkripsi AES-256-GCM ✓'
                    : 'Belum Diisi'}
                </strong>
              </p>
              {regStatusQ.data?.hasActiveLink && (
                <p className="mt-1 text-info">
                  Ada link aktif berlaku hingga{' '}
                  {formatDateTime(regStatusQ.data.expiresAt)}
                </p>
              )}
            </div>

            {canOperate && properties.length > 0 && (
              <div className="mt-4 space-y-3">
                <SelectField
                  label="Konteks Properti pada Form"
                  value={linkPropertyId}
                  onChange={(e) => setLinkPropertyId(e.target.value)}
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </SelectField>
                <div className="flex flex-wrap gap-2">
                  <Button
                    isLoading={createLinkMut.isPending}
                    onClick={() => createLinkMut.mutate()}
                  >
                    Buat Link Daftar Pribadi
                  </Button>
                  {regStatusQ.data?.hasActiveLink && (
                    <Button
                      variant="secondary"
                      isLoading={revokeLinkMut.isPending}
                      onClick={() => revokeLinkMut.mutate()}
                    >
                      Cabut Link Aktif
                    </Button>
                  )}
                </div>
              </div>
            )}

            {generatedLink && (
              <div className="mt-4 space-y-2 rounded-lg border border-primary/25 bg-primary-soft/60 p-3 text-xs">
                <p className="font-semibold text-primary">
                  Tautan Sekali Pakai (Tampil hanya sekali — kirim ke penghuni):
                </p>
                <p className="font-mono break-all text-text">{generatedLink}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard.writeText(generatedLink);
                    pushToast('Link Daftar Pribadi disalin');
                  }}
                >
                  <Copy size={14} /> Salin Link
                </Button>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold">
              <Lock size={18} className="text-primary" />
              PII Vault (Khusus Owner & Admin)
            </h2>

            {!canViewPii ? (
              <div className="mt-4 rounded-xl border border-border bg-surface-alt/50 p-5 text-center text-xs text-muted">
                <ShieldCheck size={24} className="mx-auto mb-2 text-muted" />
                Data Pribadi klien (NIK, Alamat KTP, Dokumen Identitas)
                terenkripsi dan hanya dapat dibuka oleh <strong>Owner</strong>{' '}
                atau <strong>Admin</strong>.
              </div>
            ) : revealedPii === undefined ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-muted">
                  Demi keamanan, data pribadi tidak dimuat otomatis. Setiap aksi
                  membuka data pribadi atau mengunduh KTP akan dicatat ke{' '}
                  <strong>Audit Log</strong>.
                </p>
                <Button
                  isLoading={revealPiiMut.isPending}
                  onClick={() => revealPiiMut.mutate()}
                >
                  <Lock size={15} /> Buka Data Pribadi
                </Button>
              </div>
            ) : revealedPii === null ? (
              <p className="mt-4 text-sm text-muted">
                Penghuni ini belum memiliki Data Pribadi tersimpan.
              </p>
            ) : (
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-4 border-b border-border pb-2">
                  <dt className="text-muted">Nama Lengkap KTP</dt>
                  <dd className="font-medium">{revealedPii.fullLegalName}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-border pb-2">
                  <dt className="text-muted">Identitas ({revealedPii.idType})</dt>
                  <dd className="font-mono font-medium">{revealedPii.idNumber}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-border pb-2">
                  <dt className="text-muted">Tanggal Lahir</dt>
                  <dd>{revealedPii.dateOfBirth || '—'}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-border pb-2">
                  <dt className="text-muted">Alamat KTP</dt>
                  <dd className="text-right">{revealedPii.address || '—'}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-border pb-2">
                  <dt className="text-muted">Kontak Darurat</dt>
                  <dd className="text-right">
                    {revealedPii.emergencyContactName || '—'}{' '}
                    {revealedPii.emergencyContactPhone
                      ? `(${revealedPii.emergencyContactPhone})`
                      : ''}
                  </dd>
                </div>
                <div className="pt-2">
                  {revealedPii.hasIdDocument ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void downloadKtp()}
                    >
                      <Download size={14} /> Unduh Dokumen KTP Terenkripsi
                    </Button>
                  ) : (
                    <span className="text-xs text-muted">
                      Tidak ada lampiran dokumen KTP.
                    </span>
                  )}
                </div>
              </dl>
            )}
          </Card>
        </div>
      )}

      {/* Modals & Drawers */}
      <AddonPosDrawer
        open={posOpen}
        tenantId={tenant.id}
        tenantName={tenant.displayName}
        onClose={() => setPosOpen(false)}
      />
      <RecordPaymentModal
        open={payOpen}
        tenantId={tenant.id}
        tenantName={tenant.displayName}
        openCharges={openCharges}
        onClose={() => setPayOpen(false)}
      />
      <DepositModal
        open={depOpen}
        tenantId={tenant.id}
        depositHeld={s.depositHeld}
        canRelease={canManageMaster}
        onClose={() => setDepOpen(false)}
      />
      <ReverseEntryModal
        tenantId={tenant.id}
        entryId={reverseTarget?.id ?? null}
        description={reverseTarget?.description ?? ''}
        onClose={() => setReverseTarget(null)}
      />
    </div>
  );
}
