import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Copy,
  MessageCircle,
  Package,
  Play,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { pushToast } from '@/components/ui/toast-store';
import {
  getNotificationsApi,
  runRecurringBillingApi,
} from '@/features/release2/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { formatDate, formatDateTime, formatIdr } from '@/lib/format';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

export function NotificationsPage() {
  const qc = useQueryClient();
  const { active, activePropertyId, canManageMaster } = useWorkspace();

  const notifQ = useQuery({
    queryKey: ['notifications', active.id, activePropertyId],
    queryFn: () => getNotificationsApi(active.id, activePropertyId),
  });

  const runRecurringMut = useMutation({
    mutationFn: () =>
      runRecurringBillingApi(active.id, {
        propertyId: activePropertyId ?? undefined,
        leadDays: 3,
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['notifications', active.id] });
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast(
        `Tagihan otomatis selesai: ${res.billedCount} diperpanjang, ${res.skippedCount} dilewati`,
      );
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError
          ? err.message
          : 'Gagal menjalankan tagihan bulanan otomatis',
        'error',
      ),
  });

  const copyWhatsApp = async (text: string, name: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast(`Pesan pengingat WA untuk ${name} berhasil disalin`);
    } catch {
      pushToast('Gagal menyalin ke clipboard', 'error');
    }
  };

  const data = notifQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            Pusat Notifikasi & Pengingat
          </h1>
          <p className="text-sm text-muted">
            Pantau overstay, tunggakan penghuni, stok menipis, dan jatuh tempo
            tagihan bulanan secara real-time.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void notifQ.refetch()}
          isLoading={notifQ.isFetching}
        >
          <RefreshCw size={15} /> Segarkan
        </Button>
      </div>

      {/* Summary Counters */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Overstay / Check-out</span>
            <AlertTriangle size={16} className="text-danger" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-text">
            {data?.counts.overstayOrCheckoutDue ?? 0}
          </p>
        </Card>
        <Card>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Penghuni Menunggak</span>
            <Wallet size={16} className="text-warning" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-text">
            {data?.counts.overdueDebt ?? 0}
          </p>
        </Card>
        <Card>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Stok Menipis / Habis</span>
            <Package size={16} className="text-info" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-text">
            {data?.counts.lowStock ?? 0}
          </p>
        </Card>
        <Card>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Tagihan Bulanan Jatuh Tempo</span>
            <CalendarClock size={16} className="text-primary" />
          </div>
          <p className="bizzlab-kpi-value mt-2 text-2xl font-bold text-text">
            {data?.counts.recurringDue ?? 0}
          </p>
        </Card>
      </div>

      {data && data.totalBadge === 0 && (
        <Card className="py-12 text-center">
          <CheckCircle2 size={32} className="mx-auto text-success" />
          <p className="mt-3 font-display text-base font-semibold text-text">
            Semua operasional terkendali!
          </p>
          <p className="mt-1 text-sm text-muted">
            Tidak ada overstay, tunggakan, stok menipis, atau tagihan bulanan
            yang perlu ditindaklanjuti.
          </p>
        </Card>
      )}

      {/* 1. Tagihan Bulanan Otomatis (Recurring Billing) */}
      {(data?.items.recurringDue.length ?? 0) > 0 && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarClock size={18} className="text-primary" />
              <h2 className="font-display text-base font-semibold">
                Perpanjangan Bulanan Jatuh Tempo ({data!.items.recurringDue.length})
              </h2>
            </div>
            {canManageMaster && (
              <Button
                size="sm"
                onClick={() => runRecurringMut.mutate()}
                isLoading={runRecurringMut.isPending}
              >
                <Play size={14} /> Jalankan Tagihan Bulanan Otomatis
              </Button>
            )}
          </div>
          <div className="mt-4 divide-y divide-border text-sm">
            {data!.items.recurringDue.map((item) => (
              <div
                key={item.rentalId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium text-text">
                    {item.roomCode} — {item.tenantName}{' '}
                    <span className="font-mono text-xs text-muted">
                      ({item.transactionCode})
                    </span>
                  </p>
                  <p className="text-xs text-muted">
                    {item.propertyName} • Paket: {item.ratePlanName} • Jatuh
                    tempo: {formatDate(item.currentCheckOutAt)} →{' '}
                    {formatDate(item.nextCheckOutAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={item.isOverdue ? 'danger' : 'warning'}>
                    {item.isOverdue ? 'Lewat Jatuh Tempo' : 'Segera Jatuh Tempo'}
                  </StatusBadge>
                  <span className="font-mono text-sm font-semibold tabular-nums">
                    {formatIdr(item.estimatedAmount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 2. Overstay & Check-out Hari Ini */}
      {(data?.items.overstayOrCheckoutDue.length ?? 0) > 0 && (
        <Card>
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-danger" />
            <h2 className="font-display text-base font-semibold">
              Overstay & Check-out Hari Ini (
              {data!.items.overstayOrCheckoutDue.length})
            </h2>
          </div>
          <div className="mt-4 divide-y divide-border text-sm">
            {data!.items.overstayOrCheckoutDue.map((r) => (
              <div
                key={r.rentalId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium text-text">
                    Kamar {r.roomCode} — {r.tenantName}
                  </p>
                  <p className="text-xs text-muted">
                    {r.propertyName} • Batas Check-out:{' '}
                    {formatDateTime(r.checkOutAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={r.isOverstay ? 'danger' : 'warning'}>
                    {r.isOverstay ? 'OVERSTAY' : 'Check-out Hari Ini'}
                  </StatusBadge>
                  <Link to="/rooms">
                    <Button size="sm" variant="secondary">
                      Kelola Kamar
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 3. Tunggakan Penghuni + 1-Klik Copy WA */}
      {(data?.items.overdueDebt.length ?? 0) > 0 && (
        <Card>
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-warning" />
            <h2 className="font-display text-base font-semibold">
              Pengingat Tunggakan Penghuni ({data!.items.overdueDebt.length})
            </h2>
          </div>
          <div className="mt-4 divide-y divide-border text-sm">
            {data!.items.overdueDebt.map((t) => (
              <div
                key={t.tenantId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <Link
                    to={`/tenants/${t.tenantId}`}
                    className="font-medium text-text hover:text-primary hover:underline"
                  >
                    {t.displayName}
                  </Link>
                  <p className="text-xs text-muted">
                    {t.phone || 'Nomor belum diisi'} • Total Tagihan:{' '}
                    {formatIdr(t.totalCharges)} • Terbayar:{' '}
                    {formatIdr(t.totalPayments)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone="danger">
                    <span className="font-mono tabular-nums">
                      {formatIdr(t.outstandingBalance)}
                    </span>
                  </StatusBadge>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void copyWhatsApp(t.whatsappReminderText, t.displayName)
                    }
                  >
                    <Copy size={13} /> Salin WA
                  </Button>
                  <a
                    href={buildWhatsAppUrl(t.phone, t.whatsappReminderText)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button size="sm">
                      <MessageCircle size={13} /> Kirim WA
                    </Button>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 4. Stok Katalog Menipis */}
      {(data?.items.lowStock.length ?? 0) > 0 && (
        <Card>
          <div className="flex items-center gap-2">
            <Package size={18} className="text-info" />
            <h2 className="font-display text-base font-semibold">
              Stok Katalog Menipis / Habis ({data!.items.lowStock.length})
            </h2>
          </div>
          <div className="mt-4 divide-y divide-border text-sm">
            {data!.items.lowStock.map((item) => (
              <div
                key={item.catalogItemId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium text-text">{item.name}</p>
                  <p className="text-xs text-muted">
                    {item.propertyName} • Ambang batas: ≤{' '}
                    {item.lowStockThreshold} {item.unitLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={item.isOutOfStock ? 'danger' : 'warning'}>
                    Sisa {item.stockQuantity} {item.unitLabel}
                  </StatusBadge>
                  <Link to="/catalog">
                    <Button size="sm" variant="secondary">
                      Restock
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
