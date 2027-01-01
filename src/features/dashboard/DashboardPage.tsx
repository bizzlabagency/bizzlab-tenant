import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Calendar,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { getDashboardSummaryApi } from '@/features/dashboard/api';
import { useWorkspace } from '@/features/workspace/context';
import { formatIdr } from '@/lib/format';

type PeriodPreset = 'this_month' | 'last_7d' | 'last_30d' | 'last_month';

function computePresetRange(preset: PeriodPreset): {
  from: string;
  to: string;
  label: string;
} {
  const now = new Date();
  const endToday = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );
  if (preset === 'last_7d') {
    const start = new Date(endToday.getTime() - 6 * 86_400_000);
    start.setUTCHours(0, 0, 0, 0);
    return {
      from: start.toISOString(),
      to: endToday.toISOString(),
      label: '7 Hari Terakhir',
    };
  }
  if (preset === 'last_30d') {
    const start = new Date(endToday.getTime() - 29 * 86_400_000);
    start.setUTCHours(0, 0, 0, 0);
    return {
      from: start.toISOString(),
      to: endToday.toISOString(),
      label: '30 Hari Terakhir',
    };
  }
  if (preset === 'last_month') {
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0),
    );
    const end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999),
    );
    return {
      from: start.toISOString(),
      to: end.toISOString(),
      label: 'Bulan Lalu',
    };
  }
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
  );
  return {
    from: start.toISOString(),
    to: endToday.toISOString(),
    label: 'Bulan Ini',
  };
}

export function DashboardPage() {
  const { active, activePropertyId, properties } = useWorkspace();
  const [preset, setPreset] = useState<PeriodPreset>('this_month');
  const range = useMemo(() => computePresetRange(preset), [preset]);

  const summaryQ = useQuery({
    queryKey: ['dashboard', active.id, activePropertyId, preset],
    queryFn: () => getDashboardSummaryApi(active.id, activePropertyId, range),
  });

  const data = summaryQ.data;
  const activeProp = properties.find((p) => p.id === activePropertyId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            Dashboard Operasional
          </h1>
          <p className="text-sm text-muted">
            {activeProp
              ? `Properti: ${activeProp.name} (${activeProp.code})`
              : `Seluruh Properti di ${active.name}`}{' '}
            • Periode: <strong>{range.label}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5">
            <Calendar size={14} className="text-muted" aria-hidden />
            <select
              aria-label="Filter Periode Dashboard"
              value={preset}
              onChange={(e) => setPreset(e.target.value as PeriodPreset)}
              className="h-9 bg-transparent text-xs font-medium text-text focus:outline-none"
            >
              <option value="this_month">Bulan Ini</option>
              <option value="last_7d">7 Hari Terakhir</option>
              <option value="last_30d">30 Hari Terakhir</option>
              <option value="last_month">Bulan Lalu</option>
            </select>
          </div>
          <Link to="/rooms">
            <Button>
              <BedDouble size={16} /> Kelola Kamar & Sewa
            </Button>
          </Link>
          <Link to="/tenants">
            <Button variant="secondary">Client Ledger</Button>
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Okupansi Kamar</span>
            <BedDouble size={16} className="text-primary" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-text">
            {data ? `${data.occupancy.occupancyRate}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {data?.occupancy.occupiedRooms ?? 0} terisi /{' '}
            {data?.occupancy.availableRooms ?? 0} tersedia /{' '}
            {data?.occupancy.cleaningRooms ?? 0} cleaning
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Kas Masuk Bulan Ini</span>
            <Wallet size={16} className="text-success" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-success">
            {data ? formatIdr(data.cashCollected.total) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            QRIS: {formatIdr(data?.cashCollected.byMethod.QRIS ?? 0)} • Cash:{' '}
            {formatIdr(data?.cashCollected.byMethod.CASH ?? 0)}
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Pendapatan Diakui</span>
            <TrendingUp size={16} className="text-info" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-text">
            {data ? formatIdr(data.recognizedRevenue.netRevenue) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Sewa: {formatIdr(data?.recognizedRevenue.roomRental ?? 0)} • Add-on:{' '}
            {formatIdr(data?.recognizedRevenue.addons ?? 0)}
          </p>
        </Card>

        <Card className="bizzlab-card-interactive">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Total Piutang (Outstanding)</span>
            <AlertTriangle size={16} className="text-danger" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-danger">
            {data ? formatIdr(data.receivables.totalOutstanding) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {data?.receivables.overdueTenantsCount ?? 0} penghuni menunggak •
            Deposit: {formatIdr(data?.receivables.totalDepositHeld ?? 0)}
          </p>
        </Card>
      </div>

      {/* Bottom Panels */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-base font-semibold">
            Aktivitas Hari Ini
          </h2>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg border border-border bg-surface-alt/50 p-4">
              <p className="text-xs text-muted">Check-in</p>
              <p className="bizzlab-kpi-value mt-1 text-2xl font-bold text-primary">
                {data?.operationsToday.todayCheckIns ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface-alt/50 p-4">
              <p className="text-xs text-muted">Check-out</p>
              <p className="bizzlab-kpi-value mt-1 text-2xl font-bold text-warning">
                {data?.operationsToday.todayCheckOuts ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface-alt/50 p-4">
              <p className="text-xs text-muted">Sewa Aktif</p>
              <p className="bizzlab-kpi-value mt-1 text-2xl font-bold text-success">
                {data?.operationsToday.activeRentals ?? 0}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
            <Link
              to="/expenses"
              className="rounded-lg border border-border p-3 transition-colors hover:bg-surface-alt/50"
            >
              <span className="text-muted">Pengeluaran Bulan Ini</span>
              <p className="mt-1 font-mono text-sm font-semibold text-danger">
                {formatIdr(data?.expenses?.total ?? 0)}
              </p>
            </Link>
            <Link
              to="/expenses"
              className="rounded-lg border border-border p-3 transition-colors hover:bg-surface-alt/50"
            >
              <span className="text-muted">Arus Kas Bersih (Cash Flow)</span>
              <p
                className={`mt-1 font-mono text-sm font-semibold ${
                  (data?.cashFlow?.netCashFlow ?? 0) >= 0
                    ? 'text-success'
                    : 'text-danger'
                }`}
              >
                {formatIdr(data?.cashFlow?.netCashFlow ?? 0)}
              </p>
            </Link>
            <div className="rounded-lg border border-border p-3">
              <span className="text-muted">Credit Balance Penghuni</span>
              <p className="mt-1 font-mono text-sm font-semibold text-teal">
                {formatIdr(data?.receivables.totalCreditBalance ?? 0)}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <span className="text-muted">Lebih Bayar / Tip Bulan Ini</span>
              <p className="mt-1 font-mono text-sm font-semibold text-violet">
                {formatIdr(data?.recognizedRevenue.tips ?? 0)}
              </p>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">
              Daftar Tunggakan Teratas (Client Ledger)
            </h2>
            <Link
              to="/tenants"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Lihat Semua <ArrowRight size={13} />
            </Link>
          </div>

          {(data?.receivables.topOutstandingTenants.length ?? 0) === 0 ? (
            <p className="py-10 text-center text-sm text-muted">
              Tidak ada penghuni dengan tunggakan saat ini.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-border text-sm">
              {data!.receivables.topOutstandingTenants.map((t) => (
                <Link
                  key={t.tenantId}
                  to={`/tenants/${t.tenantId}`}
                  className="flex items-center justify-between py-2.5 transition-colors hover:bg-surface-alt/50"
                >
                  <div>
                    <p className="font-medium text-text">{t.displayName}</p>
                    <p className="text-xs text-muted">{t.phone || '—'}</p>
                  </div>
                  <StatusBadge tone="danger">
                    <span className="font-mono tabular-nums">
                      {formatIdr(t.outstandingBalance)}
                    </span>
                  </StatusBadge>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
