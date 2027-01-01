import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Modal } from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/SelectField';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import { listRatePlansApi } from '@/features/catalog/api';
import type { RoomItem } from '@/features/properties/api';
import {
  addLateFeeApi,
  checkOutRentalApi,
  createRentalApi,
  extendRentalApi,
  quoteRentalApi,
  type RentalItem,
  type RentalQuoteResult,
} from '@/features/rentals/api';
import {
  downloadRentalInvoicePdfApi,
  listTenantsApi,
} from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { triggerBlobDownload } from '@/lib/files';
import {
  formatDateTime,
  formatIdr,
  localDateTimeToIso,
  toLocalDateTimeInput,
} from '@/lib/format';
import { bookingStatusTone, paymentStatusTone } from '@/lib/semantic-badges';

export function QuickBookingDrawer({
  open,
  propertyId,
  rooms,
  initialRoomId,
  onClose,
}: {
  open: boolean;
  propertyId: string;
  rooms: RoomItem[];
  initialRoomId?: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active } = useWorkspace();

  const [roomId, setRoomId] = useState(initialRoomId ?? rooms[0]?.id ?? '');
  const [tenantId, setTenantId] = useState('');
  const [ratePlanId, setRatePlanId] = useState('');
  const [checkInLocal, setCheckInLocal] = useState(() =>
    toLocalDateTimeInput(new Date()),
  );
  const [checkOutLocal, setCheckOutLocal] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 86_400_000)),
  );
  const [checkInNow, setCheckInNow] = useState(true);
  const [autoRenew, setAutoRenew] = useState(false);
  const [payNow, setPayNow] = useState('');
  const [payMethod, setPayMethod] = useState<'QRIS' | 'CASH' | 'BANK_TRANSFER'>(
    'QRIS',
  );
  const [overpayMode, setOverpayMode] = useState<'TIP' | 'CREDIT_BALANCE'>('TIP');
  const [quote, setQuote] = useState<RentalQuoteResult | null>(null);
  const [quoteErr, setQuoteErr] = useState('');

  useEffect(() => {
    if (initialRoomId) setRoomId(initialRoomId);
  }, [initialRoomId]);

  const tenantsQ = useQuery({
    queryKey: ['tenants', active.id],
    queryFn: () => listTenantsApi(active.id),
    enabled: open,
  });

  const ratePlansQ = useQuery({
    queryKey: ['rate-plans', active.id, propertyId, roomId],
    queryFn: () => listRatePlansApi(active.id, propertyId, roomId || undefined),
    enabled: open && Boolean(propertyId),
  });

  useEffect(() => {
    if (!ratePlanId && ratePlansQ.data?.[0]) {
      setRatePlanId(ratePlansQ.data[0].id);
    }
  }, [ratePlanId, ratePlansQ.data]);

  // Live quote preview + cek anti-overlap
  useEffect(() => {
    if (!open || !roomId || !ratePlanId || !checkInLocal || !checkOutLocal) {
      return;
    }
    let cancelled = false;
    setQuoteErr('');
    quoteRentalApi(active.id, {
      propertyId,
      roomId,
      ratePlanId,
      checkInAt: localDateTimeToIso(checkInLocal),
      checkOutAt: localDateTimeToIso(checkOutLocal),
    })
      .then((res) => {
        if (!cancelled) setQuote(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setQuote(null);
          setQuoteErr(err instanceof ApiError ? err.message : 'Gagal hitung tarif');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, active.id, propertyId, roomId, ratePlanId, checkInLocal, checkOutLocal]);

  const createMut = useMutation({
    mutationFn: () => {
      const amt = Number(payNow);
      return createRentalApi(active.id, {
        propertyId,
        roomId,
        tenantId,
        ratePlanId,
        checkInAt: localDateTimeToIso(checkInLocal),
        checkOutAt: localDateTimeToIso(checkOutLocal),
        checkInImmediately: checkInNow,
        autoRenew,
        ...(amt > 0
          ? {
              initialPayment: {
                amount: amt,
                method: payMethod,
                overpaymentHandling: overpayMode,
              },
            }
          : {}),
      });
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['rooms', active.id] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast(`Transaksi ${res.rental.transactionCode} berhasil dibuat`);
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal membuat sewa', 'error'),
  });

  const payAmountNum = Number(payNow) || 0;
  const isOverpay = quote && payAmountNum > quote.pricing.netAmount;

  return (
    <Drawer
      open={open}
      title="Buat Transaksi Sewa Baru"
      subtitle="Cek bentrok timestamp otomatis & posting langsung ke Client Ledger."
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
      >
        <SelectField
          label="Kamar"
          required
          value={roomId}
          onChange={(e) => setRoomId(e.target.value)}
        >
          <option value="">Pilih kamar…</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.roomCode} — {r.name} ({r.operationalStatus})
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Penghuni (Tenant)"
          required
          value={tenantId}
          onChange={(e) => setTenantId(e.target.value)}
        >
          <option value="">Pilih penghuni…</option>
          {(tenantsQ.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.displayName} {t.phone ? `(${t.phone})` : ''}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Paket Tarif (Rate Plan)"
          required
          value={ratePlanId}
          onChange={(e) => setRatePlanId(e.target.value)}
        >
          <option value="">Pilih paket tarif…</option>
          {(ratePlansQ.data ?? []).map((rp) => (
            <option key={rp.id} value={rp.id}>
              {rp.name} — {formatIdr(rp.basePrice)} / {rp.durationValue}{' '}
              {rp.billingUnit}
            </option>
          ))}
        </SelectField>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label="Check-in (Tanggal & Jam)"
            type="datetime-local"
            required
            value={checkInLocal}
            onChange={(e) => setCheckInLocal(e.target.value)}
          />
          <TextField
            label="Check-out (Tanggal & Jam)"
            type="datetime-local"
            required
            value={checkOutLocal}
            onChange={(e) => setCheckOutLocal(e.target.value)}
          />
        </div>

        {/* Live Quote Box */}
        {quoteErr && (
          <div className="rounded-lg border border-danger-border bg-danger-soft p-3 text-xs text-danger">
            {quoteErr}
          </div>
        )}
        {quote && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              quote.available
                ? 'border-success-border bg-success-soft/60'
                : 'border-danger-border bg-danger-soft/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                {quote.available ? (
                  <>
                    <CheckCircle2 size={16} className="text-success" />
                    <span className="text-success">Kamar Tersedia</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={16} className="text-danger" />
                    <span className="text-danger">Jadwal Bentrok!</span>
                  </>
                )}
              </span>
              <span className="font-mono text-base font-bold text-text tabular-nums">
                {formatIdr(quote.pricing.netAmount)}
              </span>
            </div>
            <p className="mt-1 text-xs text-body">
              {quote.pricing.ratePlanNameSnapshot} • {quote.pricing.unitCount}{' '}
              unit ({quote.pricing.durationHours} jam) ×{' '}
              {formatIdr(quote.pricing.unitPriceSnapshot)}
            </p>
          </div>
        )}

        <label className="flex items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            className="accent-primary"
            checked={checkInNow}
            onChange={(e) => setCheckInNow(e.target.checked)}
          />
          Langsung Check-in sekarang (ubah status kamar ke OCCUPIED)
        </label>

        <label className="flex items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            className="accent-primary"
            checked={autoRenew}
            onChange={(e) => setAutoRenew(e.target.checked)}
          />
          Aktifkan Perpanjangan Bulanan Otomatis (Recurring Billing)
        </label>

        <div className="border-t border-border pt-4">
          <p className="text-xs font-semibold text-muted uppercase">
            Pembayaran Awal (Opsional)
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <TextField
              label="Nominal Bayar (IDR)"
              type="number"
              min={0}
              placeholder="0 (Bayar nanti)"
              value={payNow}
              onChange={(e) => setPayNow(e.target.value)}
            />
            <SelectField
              label="Metode"
              value={payMethod}
              onChange={(e) =>
                setPayMethod(e.target.value as 'QRIS' | 'CASH' | 'BANK_TRANSFER')
              }
            >
              <option value="QRIS">QRIS</option>
              <option value="CASH">Cash</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </SelectField>
          </div>
          {isOverpay && (
            <div className="mt-3 rounded-lg border border-warning-border bg-warning-soft p-3 text-xs">
              <p className="font-semibold text-warning">
                Kelebihan bayar {formatIdr(payAmountNum - quote.pricing.netAmount)}:
              </p>
              <div className="mt-2 space-y-1.5">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="initOverpay"
                    checked={overpayMode === 'TIP'}
                    onChange={() => setOverpayMode('TIP')}
                  />
                  Catat sebagai Lebih Bayar / Tip (Non-Refundable)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="initOverpay"
                    checked={overpayMode === 'CREDIT_BALANCE'}
                    onChange={() => setOverpayMode('CREDIT_BALANCE')}
                  />
                  Simpan sebagai Credit Balance (Saldo Deposit)
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="submit"
            disabled={!quote?.available || !tenantId}
            isLoading={createMut.isPending}
          >
            Simpan Transaksi Sewa
          </Button>
        </div>
      </form>
    </Drawer>
  );
}

export function ExtendRentalModal({
  rental,
  onClose,
}: {
  rental: RentalItem | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active } = useWorkspace();
  const [newCheckOut, setNewCheckOut] = useState('');
  const [ratePlanId, setRatePlanId] = useState('');

  useEffect(() => {
    if (rental) {
      const next = new Date(new Date(rental.checkOutAt).getTime() + 86_400_000);
      setNewCheckOut(toLocalDateTimeInput(next));
      setRatePlanId(rental.segments[rental.segments.length - 1]?.ratePlanId ?? '');
    }
  }, [rental]);

  const ratePlansQ = useQuery({
    queryKey: ['rate-plans', active.id, rental?.propertyId, rental?.roomId],
    queryFn: () =>
      listRatePlansApi(active.id, rental!.propertyId, rental!.roomId),
    enabled: Boolean(rental),
  });

  const mut = useMutation({
    mutationFn: () =>
      extendRentalApi(active.id, rental!.id, {
        newCheckOutAt: localDateTimeToIso(newCheckOut),
        ratePlanId: ratePlanId || null,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      void qc.invalidateQueries({ queryKey: ['ledger'] });
      pushToast('Masa sewa berhasil diperpanjang & diposting ke Ledger');
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal perpanjang', 'error'),
  });

  return (
    <Modal
      open={Boolean(rental)}
      title={`Perpanjang Sewa (${rental?.transactionCode ?? ''})`}
      onClose={onClose}
    >
      <p className="mb-4 text-xs text-muted">
        Perpanjangan menambah <strong>Rate Segment</strong> baru dalam transaksi
        ini (bisa ganti paket, mis. Solo ↔ Sleepover) dan otomatis memposting
        tagihan baru ke Client Ledger.
      </p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
      >
        <TextField
          label="Check-out Baru"
          type="datetime-local"
          required
          value={newCheckOut}
          onChange={(e) => setNewCheckOut(e.target.value)}
        />
        <SelectField
          label="Paket Tarif Segmen Perpanjangan"
          required
          value={ratePlanId}
          onChange={(e) => setRatePlanId(e.target.value)}
        >
          <option value="">Pilih paket…</option>
          {(ratePlansQ.data ?? []).map((rp) => (
            <option key={rp.id} value={rp.id}>
              {rp.name} — {formatIdr(rp.basePrice)}
            </option>
          ))}
        </SelectField>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" isLoading={mut.isPending}>
            Konfirmasi Perpanjangan
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CheckOutModal({
  rental,
  onClose,
}: {
  rental: RentalItem | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active } = useWorkspace();
  const [nextStatus, setNextStatus] = useState<'CLEANING' | 'AVAILABLE'>(
    'CLEANING',
  );

  const mut = useMutation({
    mutationFn: () =>
      checkOutRentalApi(active.id, rental!.id, { nextRoomStatus: nextStatus }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['rooms', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast(
        res.checkedOutWithDebt
          ? 'Check-out berhasil (catatan: masih ada tunggakan di Client Ledger)'
          : 'Check-out berhasil',
      );
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal check-out', 'error'),
  });

  const unpaid =
    rental && rental.billingSummary.totalBilled > rental.billingSummary.totalPaid;

  return (
    <Modal
      open={Boolean(rental)}
      title={`Check-Out (${rental?.transactionCode ?? ''})`}
      onClose={onClose}
    >
      {unpaid && (
        <div className="mb-4 rounded-lg border border-warning-border bg-warning-soft p-3 text-xs text-warning">
          <strong>Perhatian:</strong> Transaksi ini masih memiliki sisa tagihan{' '}
          <span className="font-mono font-bold">
            {formatIdr(
              rental.billingSummary.totalBilled -
                rental.billingSummary.totalPaid,
            )}
          </span>
          . Tunggakan akan tetap aktif di Client Ledger.
        </div>
      )}
      <div className="space-y-4">
        <SelectField
          label="Status Kamar Setelah Check-Out"
          value={nextStatus}
          onChange={(e) =>
            setNextStatus(e.target.value as 'CLEANING' | 'AVAILABLE')
          }
        >
          <option value="CLEANING">CLEANING (Perlu Dibersihkan)</option>
          <option value="AVAILABLE">AVAILABLE (Langsung Siap Pakai)</option>
        </SelectField>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={mut.isPending} onClick={() => mut.mutate()}>
            Konfirmasi Check-Out
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function LateFeeModal({
  rental,
  onClose,
}: {
  rental: RentalItem | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active } = useWorkspace();
  const [amount, setAmount] = useState('25000');
  const [description, setDescription] = useState('');

  const mut = useMutation({
    mutationFn: () =>
      addLateFeeApi(active.id, rental!.id, {
        amount: Number(amount),
        description: description.trim() || undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      pushToast('Denda late check-out diposting ke Ledger');
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  return (
    <Modal
      open={Boolean(rental)}
      title="Tambah Denda Late Check-Out"
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
      >
        <TextField
          label="Nominal Denda (IDR)"
          type="number"
          min={1}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <TextField
          label="Keterangan (opsional)"
          placeholder="Lewat 2 jam dari batas check-out"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" isLoading={mut.isPending}>
            Posting Denda
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function RentalDetailModal({
  rental,
  onClose,
}: {
  rental: RentalItem | null;
  onClose: () => void;
}) {
  const { active } = useWorkspace();
  if (!rental) return null;

  const downloadInvoice = async () => {
    try {
      const { blob, filename } = await downloadRentalInvoicePdfApi(
        active.id,
        rental.id,
      );
      triggerBlobDownload(blob, filename);
      pushToast(`Invoice ${filename} berhasil diunduh`);
    } catch {
      pushToast('Gagal mengunduh Invoice PDF', 'error');
    }
  };

  return (
    <Modal
      open={Boolean(rental)}
      wide
      title={`Detail Sewa ${rental.transactionCode}`}
      onClose={onClose}
    >
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={bookingStatusTone(rental.bookingStatus)}>
            {rental.bookingStatus}
          </StatusBadge>
          <StatusBadge
            tone={paymentStatusTone(rental.billingSummary.paymentStatus)}
          >
            {rental.billingSummary.paymentStatus}
          </StatusBadge>
          <span className="ml-auto font-mono text-xs text-muted">
            {formatDateTime(rental.checkInAt)} →{' '}
            {formatDateTime(rental.checkOutAt)}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-surface-alt/50 p-3 text-center">
          <div>
            <p className="text-xs text-muted">Total Tagihan</p>
            <p className="font-mono font-semibold">
              {formatIdr(rental.billingSummary.totalBilled)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted">Terbayar (FIFO)</p>
            <p className="font-mono font-semibold text-success">
              {formatIdr(rental.billingSummary.totalPaid)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted">Sisa</p>
            <p className="font-mono font-semibold text-danger">
              {formatIdr(
                Math.max(
                  0,
                  rental.billingSummary.totalBilled -
                    rental.billingSummary.totalPaid,
                ),
              )}
            </p>
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
            Riwayat Rate Segments ({rental.segments.length})
          </h3>
          <div className="divide-y divide-border rounded-lg border border-border">
            {rental.segments.map((seg, idx) => (
              <div
                key={seg.segmentId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <div>
                  <p className="font-medium text-text">
                    #{idx + 1} {seg.ratePlanNameSnapshot} ({seg.segmentType})
                  </p>
                  <p className="text-muted">
                    {formatDateTime(seg.startAt)} → {formatDateTime(seg.endAt)}{' '}
                    • {seg.unitCount} × {formatIdr(seg.unitPriceSnapshot)}
                  </p>
                </div>
                <p className="font-mono font-semibold tabular-nums">
                  {formatIdr(seg.netAmount)}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={() => void downloadInvoice()}>
            <FileText size={15} /> Unduh Invoice PDF
          </Button>
          <Button onClick={onClose}>Tutup</Button>
        </div>
      </div>
    </Modal>
  );
}
