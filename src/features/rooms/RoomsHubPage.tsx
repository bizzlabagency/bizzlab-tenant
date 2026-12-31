import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Clock,
  LayoutGrid,
  Plus,
  Table as TableIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { pushToast } from '@/components/ui/toast-store';
import {
  listRoomsApi,
  updateRoomStatusApi,
  type RoomStatus,
} from '@/features/properties/api';
import {
  checkInRentalApi,
  listRentalsApi,
  type RentalItem,
} from '@/features/rentals/api';
import {
  CheckOutModal,
  ExtendRentalModal,
  LateFeeModal,
  QuickBookingDrawer,
  RentalDetailModal,
} from '@/features/rentals/RentalModals';
import { listTenantsApi } from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { formatDateTime, formatIdr } from '@/lib/format';
import {
  bookingStatusTone,
  paymentStatusTone,
  roomStatusTone,
} from '@/lib/semantic-badges';

type ViewMode = 'rack' | 'timeline' | 'table';

export function RoomsHubPage() {
  const qc = useQueryClient();
  const { active, properties, activePropertyId, canOperate } = useWorkspace();
  const property =
    properties.find((p) => p.id === activePropertyId) ?? properties[0] ?? null;

  const [viewMode, setViewMode] = useState<ViewMode>('rack');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingRoomId, setBookingRoomId] = useState<string | undefined>();
  const [extendTarget, setExtendTarget] = useState<RentalItem | null>(null);
  const [checkOutTarget, setCheckOutTarget] = useState<RentalItem | null>(null);
  const [lateFeeTarget, setLateFeeTarget] = useState<RentalItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<RentalItem | null>(null);

  const roomsQ = useQuery({
    queryKey: ['rooms', active.id, property?.id],
    queryFn: () => listRoomsApi(active.id, property!.id),
    enabled: Boolean(property),
  });

  const rentalsQ = useQuery({
    queryKey: ['rentals', active.id, property?.id],
    queryFn: () => listRentalsApi(active.id, { propertyId: property!.id }),
    enabled: Boolean(property),
  });

  const tenantsQ = useQuery({
    queryKey: ['tenants', active.id],
    queryFn: () => listTenantsApi(active.id),
  });

  const tenantMap = useMemo(
    () => new Map((tenantsQ.data ?? []).map((t) => [t.id, t])),
    [tenantsQ.data],
  );
  const roomMap = useMemo(
    () => new Map((roomsQ.data ?? []).map((r) => [r.id, r])),
    [roomsQ.data],
  );

  const activeRentalByRoom = useMemo(() => {
    const map = new Map<string, RentalItem>();
    for (const r of rentalsQ.data ?? []) {
      if (r.bookingStatus === 'CHECKED_IN' || r.bookingStatus === 'RESERVED') {
        if (!map.has(r.roomId) || r.bookingStatus === 'CHECKED_IN') {
          map.set(r.roomId, r);
        }
      }
    }
    return map;
  }, [rentalsQ.data]);

  const checkInMut = useMutation({
    mutationFn: (rentalId: string) => checkInRentalApi(active.id, rentalId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['rooms', active.id] });
      pushToast('Penghuni berhasil Check-in');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const roomStatusMut = useMutation({
    mutationFn: ({
      roomId,
      operationalStatus,
    }: {
      roomId: string;
      operationalStatus: RoomStatus;
    }) =>
      updateRoomStatusApi(active.id, property!.id, roomId, {
        operationalStatus,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rooms', active.id] });
      pushToast('Status kamar diperbarui');
    },
  });

  // 14-day window untuk Calendar Timeline
  const timelineDays = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return Array.from({ length: 14 }, (_, idx) => {
      const d = new Date(start.getTime() + idx * 86_400_000);
      return d;
    });
  }, []);

  if (!property) {
    return (
      <EmptyState
        title="Belum ada properti"
        description="Buat properti dan unit kamar terlebih dahulu di menu Properti & Kamar."
        action={
          <Link to="/properties">
            <Button>Ke Properti & Kamar</Button>
          </Link>
        }
      />
    );
  }

  const rooms = (roomsQ.data ?? []).filter(
    (r) => statusFilter === 'ALL' || r.operationalStatus === statusFilter,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            Kamar & Transaksi Sewa
          </h1>
          <p className="text-sm text-muted">
            Properti: <strong>{property.name}</strong> ({property.code})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Hybrid Switcher */}
          <div className="inline-flex rounded-lg border border-border bg-surface p-1 text-xs">
            {(
              [
                ['rack', 'Room Rack', LayoutGrid],
                ['timeline', 'Calendar', Calendar],
                ['table', 'Transaksi', TableIcon],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  viewMode === id
                    ? 'bg-primary text-on-primary'
                    : 'text-muted hover:text-text'
                }`}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>

          {canOperate && (
            <Button
              onClick={() => {
                setBookingRoomId(roomsQ.data?.[0]?.id);
                setBookingOpen(true);
              }}
            >
              <Plus size={16} /> Sewa Baru
            </Button>
          )}
        </div>
      </div>

      {/* MODE 1: ROOM RACK GRID (DEFAULT) */}
      {viewMode === 'rack' && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                'ALL',
                'AVAILABLE',
                'OCCUPIED',
                'RESERVED',
                'CLEANING',
                'MAINTENANCE',
              ] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === st
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border bg-surface text-muted hover:text-text'
                }`}
              >
                {st === 'ALL' ? `Semua (${roomsQ.data?.length ?? 0})` : st}
              </button>
            ))}
          </div>

          {rooms.length === 0 ? (
            <EmptyState
              title="Tidak ada kamar pada filter ini"
              description="Tambahkan unit kamar baru atau ubah filter status."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {rooms.map((room) => {
                const activeRental = activeRentalByRoom.get(room.id);
                const tenant = activeRental
                  ? tenantMap.get(activeRental.tenantId)
                  : undefined;
                const latestSeg =
                  activeRental?.segments[activeRental.segments.length - 1];

                return (
                  <Card
                    key={room.id}
                    className="bizzlab-card-interactive flex flex-col justify-between p-4 sm:p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-base font-bold text-primary">
                            {room.roomCode}
                          </span>
                          <p className="text-xs text-muted">
                            {room.name} {room.floor ? `• Lt. ${room.floor}` : ''}
                          </p>
                        </div>
                        <StatusBadge tone={roomStatusTone(room.operationalStatus)}>
                          {room.operationalStatus}
                        </StatusBadge>
                      </div>

                      {activeRental ? (
                        <div className="mt-4 space-y-2 rounded-lg border border-border bg-surface-alt/50 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              to={`/tenants/${activeRental.tenantId}`}
                              className="font-semibold text-text hover:text-primary hover:underline"
                            >
                              {tenant?.displayName ?? 'Penghuni'}
                            </Link>
                            <StatusBadge
                              tone={paymentStatusTone(
                                activeRental.billingSummary.paymentStatus,
                              )}
                            >
                              {activeRental.billingSummary.paymentStatus}
                            </StatusBadge>
                          </div>
                          <p className="text-muted">
                            Paket:{' '}
                            <strong className="text-text">
                              {latestSeg?.ratePlanNameSnapshot ?? '—'}
                            </strong>
                          </p>
                          <p className="inline-flex items-center gap-1 text-muted">
                            <Clock size={12} /> Keluar:{' '}
                            {formatDateTime(activeRental.checkOutAt)}
                          </p>
                        </div>
                      ) : (
                        <p className="mt-4 rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted">
                          Kamar tidak sedang ditempati
                        </p>
                      )}
                    </div>

                    {canOperate && (
                      <div className="mt-4 flex flex-wrap gap-1.5 border-t border-border pt-3">
                        {!activeRental && room.operationalStatus === 'CLEANING' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              roomStatusMut.mutate({
                                roomId: room.id,
                                operationalStatus: 'AVAILABLE',
                              })
                            }
                          >
                            Tandai Siap Pakai
                          </Button>
                        )}
                        {!activeRental && room.operationalStatus === 'AVAILABLE' && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setBookingRoomId(room.id);
                              setBookingOpen(true);
                            }}
                          >
                            Booking / Check-in
                          </Button>
                        )}
                        {activeRental?.bookingStatus === 'RESERVED' && (
                          <Button
                            size="sm"
                            onClick={() => checkInMut.mutate(activeRental.id)}
                          >
                            Check-In
                          </Button>
                        )}
                        {activeRental?.bookingStatus === 'CHECKED_IN' && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setExtendTarget(activeRental)}
                            >
                              Perpanjang
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setLateFeeTarget(activeRental)}
                            >
                              + Denda
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => setCheckOutTarget(activeRental)}
                            >
                              Check-Out
                            </Button>
                          </>
                        )}
                        {activeRental && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDetailTarget(activeRental)}
                          >
                            Detail
                          </Button>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* MODE 2: CALENDAR TIMELINE (14-DAY MATRIX) */}
      {viewMode === 'timeline' && (
        <Card className="overflow-x-auto p-4">
          <p className="mb-3 text-xs text-muted">
            Matriks Ketersediaan 14 Hari Mendatang — klik slot untuk membuat
            reservasi.
          </p>
          <table className="w-full min-w-[780px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="w-28 py-2 pr-3 text-left">Kamar</th>
                {timelineDays.map((day) => (
                  <th key={day.toISOString()} className="px-1 py-2 text-center">
                    <div>
                      {day.toLocaleDateString('id-ID', { weekday: 'short' })}
                    </div>
                    <div className="font-mono font-semibold text-text">
                      {day.getDate()}/{day.getMonth() + 1}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(roomsQ.data ?? []).map((room) => (
                <tr key={room.id}>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-primary">
                    {room.roomCode}
                  </td>
                  {timelineDays.map((day) => {
                    const dayStart = day.getTime();
                    const dayEnd = dayStart + 86_400_000;
                    const match = (rentalsQ.data ?? []).find(
                      (r) =>
                        r.roomId === room.id &&
                        (r.bookingStatus === 'RESERVED' ||
                          r.bookingStatus === 'CHECKED_IN') &&
                        new Date(r.checkInAt).getTime() < dayEnd &&
                        new Date(r.checkOutAt).getTime() > dayStart,
                    );
                    const tenantName = match
                      ? tenantMap.get(match.tenantId)?.displayName
                      : null;

                    return (
                      <td key={day.toISOString()} className="p-0.5 text-center">
                        {match ? (
                          <button
                            type="button"
                            onClick={() => setDetailTarget(match)}
                            title={`${match.transactionCode} — ${tenantName ?? ''}`}
                            className={`w-full truncate rounded px-1 py-1.5 text-[10px] font-semibold ${
                              match.bookingStatus === 'CHECKED_IN'
                                ? 'bg-primary text-on-primary'
                                : 'bg-info-soft text-info border border-info-border'
                            }`}
                          >
                            {tenantName?.slice(0, 6) ?? 'Terisi'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canOperate}
                            onClick={() => {
                              setBookingRoomId(room.id);
                              setBookingOpen(true);
                            }}
                            className="h-7 w-full rounded bg-surface-alt/40 hover:bg-primary-soft/60"
                            aria-label={`Slot kosong ${room.roomCode}`}
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* MODE 3: TABLE TRANSAKSI SEWA */}
      {viewMode === 'table' && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted uppercase">
              <tr>
                <th className="pb-2 pr-3">Kode</th>
                <th className="pb-2 pr-3">Kamar</th>
                <th className="pb-2 pr-3">Penghuni</th>
                <th className="pb-2 pr-3">Periode</th>
                <th className="pb-2 pr-3 text-right">Tagihan</th>
                <th className="pb-2 pr-3">Bayar</th>
                <th className="pb-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(rentalsQ.data ?? []).map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setDetailTarget(r)}
                  className="cursor-pointer hover:bg-surface-alt/50"
                >
                  <td className="py-3 pr-3 font-mono text-xs font-semibold text-primary">
                    {r.transactionCode}
                  </td>
                  <td className="py-3 pr-3 font-mono font-medium">
                    {roomMap.get(r.roomId)?.roomCode ?? '—'}
                  </td>
                  <td className="py-3 pr-3 font-medium">
                    {tenantMap.get(r.tenantId)?.displayName ?? '—'}
                  </td>
                  <td className="py-3 pr-3 text-xs text-muted">
                    {formatDateTime(r.checkInAt)} → {formatDateTime(r.checkOutAt)}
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
                  <td className="py-3">
                    <StatusBadge tone={bookingStatusTone(r.bookingStatus)}>
                      {r.bookingStatus}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Drawers & Modals */}
      <QuickBookingDrawer
        open={bookingOpen}
        propertyId={property.id}
        rooms={roomsQ.data ?? []}
        initialRoomId={bookingRoomId}
        onClose={() => setBookingOpen(false)}
      />
      <ExtendRentalModal
        rental={extendTarget}
        onClose={() => setExtendTarget(null)}
      />
      <CheckOutModal
        rental={checkOutTarget}
        onClose={() => setCheckOutTarget(null)}
      />
      <LateFeeModal
        rental={lateFeeTarget}
        onClose={() => setLateFeeTarget(null)}
      />
      <RentalDetailModal
        rental={detailTarget}
        onClose={() => setDetailTarget(null)}
      />
    </div>
  );
}
