import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { getDashboardSummaryApi } from '@/features/dashboard/api';
import { useWorkspace } from '@/features/workspace/context';
import { formatIdr } from '@/lib/format';

export function DashboardPage() {
  const { active, activePropertyId, properties } = useWorkspace();

  const summaryQ = useQuery({
    queryKey: ['dashboard', active.id, activePropertyId],
    queryFn: () => getDashboardSummaryApi(active.id, activePropertyId),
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
              : `Seluruh Properti di ${active.name}`}
          </p>
        </div>
        <div className="flex gap-2">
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
