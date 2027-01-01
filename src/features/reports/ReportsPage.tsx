import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  Download,
  FileSpreadsheet,
  Percent,
  Printer,
  TrendingDown,
  TrendingUp,
  Upload,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { CategoryBadge, StatusBadge } from '@/components/ui/SemanticBadge';
import { pushToast } from '@/components/ui/toast-store';
import {
  downloadReportCsvApi,
  downloadReportExcelApi,
  getFinancialReportApi,
  type ExcelExportDataset,
  type ExportDataset,
} from '@/features/reports/api';
import { ExcelImportModal } from '@/features/reports/ExcelImportModal';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { triggerBlobDownload } from '@/lib/files';
import { formatDate, formatIdr } from '@/lib/format';

function toDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthStartDate(): string {
  const now = new Date();
  return toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1));
}

function todayDate(): string {
  return toDateInputValue(new Date());
}

const EXPORT_ITEMS: Array<{
  dataset: ExportDataset;
  title: string;
  subtitle: string;
}> = [
  {
    dataset: 'cashflow',
    title: 'Buku Arus Kas (Cash Flow)',
    subtitle: 'Gabungan kas masuk & kas keluar kronologis',
  },
  {
    dataset: 'rentals',
    title: 'Rekap Transaksi Sewa',
    subtitle: 'Kamar, paket tarif, durasi, tagihan & status bayar',
  },
  {
    dataset: 'expenses',
    title: 'Daftar Pengeluaran Operasional',
    subtitle: 'Termasuk kategori, vendor, metode & status void',
  },
  {
    dataset: 'receivables',
    title: 'Rekap Piutang & Saldo Penghuni',
    subtitle: 'Total sewa, add-on, tunggakan, kredit & deposit',
  },
];

export function ReportsPage() {
  const { active, activePropertyId, properties, canViewAudit, canManageMaster } =
    useWorkspace();
  const [fromDate, setFromDate] = useState(monthStartDate);
  const [toDate, setToDate] = useState(todayDate);
  const [exporting, setExporting] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const parsedFrom = fromDate ? new Date(`${fromDate}T00:00:00.000Z`) : null;
  const parsedTo = toDate ? new Date(`${toDate}T23:59:59.999Z`) : null;
  const hasValidRange = Boolean(
    parsedFrom &&
      parsedTo &&
      !Number.isNaN(parsedFrom.getTime()) &&
      !Number.isNaN(parsedTo.getTime()),
  );
  const fromIso = hasValidRange ? parsedFrom!.toISOString() : '';
  const toIso = hasValidRange ? parsedTo!.toISOString() : '';

  const reportQ = useQuery({
    queryKey: ['reports', active.id, activePropertyId, fromDate, toDate],
    queryFn: () =>
      getFinancialReportApi(active.id, {
        propertyId: activePropertyId,
        from: fromIso,
        to: toIso,
      }),
    enabled: canViewAudit && hasValidRange,
  });

  if (!canViewAudit) {
    return (
      <EmptyState
        title="Akses Laporan Dibatasi"
        description="Laporan keuangan lengkap dan ekspor data hanya tersedia untuk Owner, Admin, dan Viewer."
      />
    );
  }

  const isPlanLocked =
    reportQ.error instanceof ApiError &&
    reportQ.error.code === 'PLAN_LIMIT_REACHED';

  if (isPlanLocked) {
    return (
      <Card className="mx-auto max-w-xl space-y-4 py-10 text-center">
        <h1 className="font-display text-xl font-bold">
          Laporan Keuangan P&L & Ekspor Excel (Pro Plan)
        </h1>
        <p className="text-sm text-muted">
          Laporan P&L lengkap, analitik okupansi, komparasi properti, serta
          Import & Export Excel (<code>.xlsx</code>) tersedia di{' '}
          <strong>Pro Plan (Rp 199.000/bulan/akun)</strong>. Anda tetap bisa
          mengunduh CSV dasar atau upgrade kapan saja.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/billing">
            <Button>Lihat Paket Pro Plan</Button>
          </Link>
          <Button
            variant="secondary"
            isLoading={exporting === 'csv:cashflow'}
            onClick={() => void handleExport('cashflow')}
          >
            <Download size={14} /> Unduh CSV Arus Kas (Gratis)
          </Button>
        </div>
      </Card>
    );
  }

  const applyPreset = (kind: 'this_month' | 'last_month' | 'last_90d' | 'ytd') => {
    const now = new Date();
    if (kind === 'this_month') {
      setFromDate(toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)));
      setToDate(toDateInputValue(now));
    } else if (kind === 'last_month') {
      setFromDate(
        toDateInputValue(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      );
      setToDate(toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 0)));
    } else if (kind === 'last_90d') {
      setFromDate(toDateInputValue(new Date(now.getTime() - 89 * 86_400_000)));
      setToDate(toDateInputValue(now));
    } else {
      setFromDate(toDateInputValue(new Date(now.getFullYear(), 0, 1)));
      setToDate(toDateInputValue(now));
    }
  };

  const handleExport = async (dataset: ExportDataset) => {
    setExporting(`csv:${dataset}`);
    try {
      const { blob, filename } = await downloadReportCsvApi(active.id, {
        dataset,
        propertyId: activePropertyId,
        from: fromIso,
        to: toIso,
      });
      triggerBlobDownload(blob, filename);
      pushToast(`Berhasil mengunduh ${filename} (dicatat di Audit Log)`);
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal mengekspor CSV',
        'error',
      );
    } finally {
      setExporting(null);
    }
  };

  const handleExportExcel = async (dataset: ExcelExportDataset) => {
    setExporting(`xlsx:${dataset}`);
    try {
      const { blob, filename } = await downloadReportExcelApi(active.id, {
        dataset,
        propertyId: activePropertyId,
        from: fromIso,
        to: toIso,
      });
      triggerBlobDownload(blob, filename);
      pushToast(`Berhasil mengunduh Excel ${filename} (dicatat di Audit Log)`);
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal mengekspor Excel',
        'error',
      );
    } finally {
      setExporting(null);
    }
  };

  const data = reportQ.data;
  const activeProp = properties.find((p) => p.id === activePropertyId);
  const maxTimelineVal = Math.max(
    1,
    ...(data?.timeline ?? []).flatMap((b) => [b.cashIn, b.expenses]),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            Laporan Keuangan & Analitik Okupansi
          </h1>
          <p className="text-sm text-muted">
            {activeProp
              ? `Properti: ${activeProp.name} (${activeProp.code})`
              : `Seluruh Properti di ${active.name}`}{' '}
            • Rentang: <strong>{formatDate(fromIso)}</strong> s/d{' '}
            <strong>{formatDate(toIso)}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {canManageMaster && (
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Import Excel
            </Button>
          )}
          <Button
            isLoading={exporting === 'xlsx:all'}
            onClick={() => void handleExportExcel('all')}
          >
            <FileSpreadsheet size={15} /> Export Excel Lengkap (.xlsx)
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer size={15} /> Cetak P&L
          </Button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <Card className="print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => applyPreset('this_month')}
            >
              Bulan Ini
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => applyPreset('last_month')}
            >
              Bulan Lalu
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => applyPreset('last_90d')}
            >
              90 Hari
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => applyPreset('ytd')}
            >
              Tahun Ini (YTD)
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-muted">
              Dari
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 text-muted">
              Sampai
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              />
            </label>
          </div>
        </div>
      </Card>

      {reportQ.isError && (
        <Card className="border-danger-border bg-danger-soft/50 text-sm text-danger">
          {reportQ.error instanceof ApiError
            ? reportQ.error.message
            : 'Gagal memuat laporan keuangan.'}
        </Card>
      )}

      {/* Executive KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Kas Masuk (Cash In)</span>
            <Wallet size={16} className="text-success" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-success">
            {data ? formatIdr(data.summary.cashIn) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Transfer: {formatIdr(data?.summary.cashInByMethod.BANK_TRANSFER ?? 0)}{' '}
            • QRIS: {formatIdr(data?.summary.cashInByMethod.QRIS ?? 0)}
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Total Pengeluaran</span>
            <TrendingDown size={16} className="text-danger" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-danger">
            {data ? formatIdr(data.summary.totalExpenses) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Arus Kas Bersih:{' '}
            <strong className="font-mono text-text">
              {data ? formatIdr(data.summary.netCashFlow) : '—'}
            </strong>
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Laba Operasional (P&L)</span>
            <TrendingUp size={16} className="text-primary" />
          </div>
          <p
            className={`bizzlab-kpi-value mt-2 text-2xl font-bold ${
              (data?.summary.netOperatingProfit ?? 0) >= 0
                ? 'text-primary'
                : 'text-danger'
            }`}
          >
            {data ? formatIdr(data.summary.netOperatingProfit) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Margin: <strong>{data?.summary.profitMarginPct ?? 0}%</strong> •
            Rev: {formatIdr(data?.summary.recognizedRevenue.netRevenue ?? 0)}
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Okupansi Periode</span>
            <Percent size={16} className="text-teal" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-text">
            {data ? `${data.summary.periodOccupancyRate}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {data?.summary.totalRentals ?? 0} sewa pada{' '}
            {data?.summary.totalActiveRooms ?? 0} kamar aktif
          </p>
        </Card>
      </div>

      {/* Cash Flow Timeline Bar Chart */}
      {data && data.timeline.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 size={18} className="text-primary" />
              <h2 className="font-display text-base font-semibold">
                Tren Kas Masuk vs Pengeluaran (
                {data.period.granularity === 'DAY' ? 'Harian' : 'Bulanan'})
              </h2>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-success" />
                Kas Masuk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-danger" />
                Pengeluaran
              </span>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto pb-2">
            <div className="flex h-48 min-w-[520px] items-end gap-1.5 border-b border-border px-1 pt-4">
              {data.timeline.map((b) => {
                const inPct = Math.max(
                  b.cashIn > 0 ? 4 : 0,
                  Math.round((b.cashIn / maxTimelineVal) * 100),
                );
                const outPct = Math.max(
                  b.expenses > 0 ? 4 : 0,
                  Math.round((b.expenses / maxTimelineVal) * 100),
                );
                const shortLabel =
                  data.period.granularity === 'DAY'
                    ? b.bucket.slice(8)
                    : b.bucket.slice(5);
                return (
                  <div
                    key={b.bucket}
                    className="group flex flex-1 flex-col items-center gap-1"
                    title={`${b.bucket}\nKas Masuk: ${formatIdr(b.cashIn)}\nPengeluaran: ${formatIdr(b.expenses)}\nNet: ${formatIdr(b.netCashFlow)}`}
                  >
                    <div className="flex h-36 w-full items-end justify-center gap-0.5">
                      <div
                        className="w-2.5 rounded-t bg-success/85 transition-all group-hover:bg-success"
                        style={{ height: `${inPct}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t bg-danger/80 transition-all group-hover:bg-danger"
                        style={{ height: `${outPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-muted">
                      {shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {/* P&L Breakdown + Rate Plan Mix */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-base font-semibold">
            Ringkasan Laba-Rugi (P&L Statement)
          </h2>
          <div className="mt-4 divide-y divide-border text-sm">
            <div className="flex justify-between py-2.5">
              <span className="text-muted">Pendapatan Sewa Kamar</span>
              <span className="font-mono font-medium tabular-nums">
                {formatIdr(data?.summary.recognizedRevenue.roomRental ?? 0)}
              </span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-muted">Pendapatan Jajanan / Add-on</span>
              <span className="font-mono font-medium tabular-nums">
                {formatIdr(data?.summary.recognizedRevenue.addons ?? 0)}
              </span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-muted">Biaya Tambahan & Denda</span>
              <span className="font-mono font-medium tabular-nums">
                {formatIdr(data?.summary.recognizedRevenue.fees ?? 0)}
              </span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-muted">Lebih Bayar / Tip</span>
              <span className="font-mono font-medium tabular-nums">
                {formatIdr(data?.summary.recognizedRevenue.tips ?? 0)}
              </span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-muted">Diskon & Penyesuaian Kredit</span>
              <span className="font-mono font-medium text-warning tabular-nums">
                -{formatIdr(data?.summary.recognizedRevenue.discounts ?? 0)}
              </span>
            </div>
            <div className="flex justify-between py-2.5 font-semibold">
              <span>Total Pendapatan Diakui (Net Revenue)</span>
              <span className="font-mono tabular-nums">
                {formatIdr(data?.summary.recognizedRevenue.netRevenue ?? 0)}
              </span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-danger">Total Pengeluaran Operasional</span>
              <span className="font-mono font-semibold text-danger tabular-nums">
                -{formatIdr(data?.summary.totalExpenses ?? 0)}
              </span>
            </div>
            <div className="flex justify-between bg-surface-alt/50 px-2 py-3 text-base font-bold">
              <span>Laba Operasional Bersih</span>
              <span
                className={`font-mono tabular-nums ${
                  (data?.summary.netOperatingProfit ?? 0) >= 0
                    ? 'text-success'
                    : 'text-danger'
                }`}
              >
                {formatIdr(data?.summary.netOperatingProfit ?? 0)}
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="font-display text-base font-semibold">
            Komposisi Paket Tarif (Rate Plan Mix)
          </h2>
          {(data?.byRatePlan.length ?? 0) === 0 ? (
            <p className="py-12 text-center text-sm text-muted">
              Belum ada segmen sewa pada periode ini.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-border text-sm">
              {data!.byRatePlan.map((rp) => (
                <div
                  key={`${rp.name}-${rp.billingUnit}`}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="font-medium text-text">{rp.name}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <CategoryBadge tone="primary">
                        {rp.billingUnit}
                      </CategoryBadge>
                      <span className="text-xs text-muted">
                        {rp.segmentCount} segmen • {rp.unitCountTotal} unit
                      </span>
                    </div>
                  </div>
                  <p className="font-mono font-semibold text-text tabular-nums">
                    {formatIdr(rp.netRevenue)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Per-Property Performance */}
      {(data?.byProperty.length ?? 0) > 0 && (
        <Card>
          <div className="flex items-center gap-2">
            <Building2 size={18} className="text-primary" />
            <h2 className="font-display text-base font-semibold">
              Performa per Properti
            </h2>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs text-muted uppercase">
                <tr>
                  <th className="py-2 pr-3">Properti</th>
                  <th className="py-2 pr-3 text-right">Kamar / Sewa</th>
                  <th className="py-2 pr-3 text-right">Okupansi</th>
                  <th className="py-2 pr-3 text-right">Kas Masuk</th>
                  <th className="py-2 pr-3 text-right">Pengeluaran</th>
                  <th className="py-2 text-right">Laba Operasional</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data!.byProperty.map((p) => (
                  <tr key={p.propertyId}>
                    <td className="py-2.5 pr-3 font-medium">
                      {p.propertyName}{' '}
                      <span className="font-mono text-xs text-muted">
                        ({p.propertyCode})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-xs text-muted">
                      {p.activeRooms} kamar • {p.rentalCount} sewa
                    </td>
                    <td className="py-2.5 pr-3 text-right">
                      <StatusBadge
                        tone={
                          p.occupancyRate >= 70
                            ? 'success'
                            : p.occupancyRate >= 35
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {p.occupancyRate}%
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-success tabular-nums">
                      {formatIdr(p.cashIn)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-danger tabular-nums">
                      {formatIdr(p.expenses)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                      {formatIdr(p.netOperatingProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* CSV / Excel Export Hub */}
      <Card className="print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">
              Ekspor Data Excel / CSV (UTF-8 BOM)
            </h2>
            <p className="text-xs text-muted">
              Dilengkapi sanitasi anti-CSV Formula Injection & setiap unduhan
              tercatat otomatis di Audit Log.
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {EXPORT_ITEMS.map((item) => (
            <div
              key={item.dataset}
              className="flex flex-col justify-between rounded-xl border border-border bg-surface-alt/40 p-4"
            >
              <div>
                <p className="text-sm font-semibold text-text">{item.title}</p>
                <p className="mt-1 text-xs text-muted">{item.subtitle}</p>
              </div>
              <div className="mt-4 flex gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  isLoading={exporting === `xlsx:${item.dataset}`}
                  onClick={() => void handleExportExcel(item.dataset)}
                >
                  <FileSpreadsheet size={14} /> Excel
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  isLoading={exporting === `csv:${item.dataset}`}
                  onClick={() => void handleExport(item.dataset)}
                >
                  <Download size={14} /> CSV
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <ExcelImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
      />
    </div>
  );
}
