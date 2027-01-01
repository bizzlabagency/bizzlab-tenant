import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Modal } from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/SelectField';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import { listCatalogItemsApi } from '@/features/catalog/api';
import {
  depositActionApi,
  postAddonChargeApi,
  recordPaymentApi,
  reverseLedgerEntryApi,
  type OpenChargeItem,
} from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { fileToDataUrl } from '@/lib/files';
import { formatDate, formatIdr } from '@/lib/format';

/**
 * Mini-POS Drawer untuk menambah belanja Jajanan / Laundry / Toiletries / Custom Charge ke Client Ledger.
 */
export function AddonPosDrawer({
  open,
  tenantId,
  tenantName,
  onClose,
}: {
  open: boolean;
  tenantId: string;
  tenantName: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active, properties, activePropertyId } = useWorkspace();
  const [propertyId, setPropertyId] = useState(
    activePropertyId ?? properties[0]?.id ?? '',
  );
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [notes, setNotes] = useState('');

  const catalogQ = useQuery({
    queryKey: ['catalog-items', active.id, propertyId],
    queryFn: () => listCatalogItemsApi(active.id, propertyId),
    enabled: open && Boolean(propertyId),
  });

  const items = (catalogQ.data ?? []).filter((i) => i.isActive);

  const subtotal = useMemo(() => {
    let sum = 0;
    for (const item of items) {
      const q = cart[item.id] ?? 0;
      sum += q * item.unitPrice;
    }
    if (customName.trim() && Number(customPrice) > 0) {
      sum += Number(customPrice);
    }
    return sum;
  }, [cart, items, customName, customPrice]);

  const mut = useMutation({
    mutationFn: () => {
      const lineItems: Array<{
        catalogItemId?: string;
        customName?: string;
        unitPrice?: number;
        qty: number;
      }> = [];
      for (const item of items) {
        const q = cart[item.id] ?? 0;
        if (q > 0) lineItems.push({ catalogItemId: item.id, qty: q });
      }
      if (customName.trim() && Number(customPrice) > 0) {
        lineItems.push({
          customName: customName.trim(),
          unitPrice: Number(customPrice),
          qty: 1,
        });
      }
      return postAddonChargeApi(active.id, tenantId, {
        propertyId,
        lineItems,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      setCart({});
      setCustomName('');
      setCustomPrice('');
      setNotes('');
      void qc.invalidateQueries({ queryKey: ['ledger', active.id, tenantId] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast('Belanja add-on berhasil dicatat ke Client Ledger');
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const bump = (id: string, delta: number) =>
    setCart((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });

  return (
    <Drawer
      open={open}
      title="Tambah Jajanan & Layanan (Mini-POS)"
      subtitle={`Penghuni: ${tenantName}`}
      onClose={onClose}
    >
      <div className="space-y-5">
        <SelectField
          label="Properti"
          value={propertyId}
          onChange={(e) => {
            setPropertyId(e.target.value);
            setCart({});
          }}
        >
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.code})
            </option>
          ))}
        </SelectField>

        <div>
          <p className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
            Katalog Properti
          </p>
          <div className="divide-y divide-border rounded-xl border border-border">
            {items.map((item) => {
              const qty = cart[item.id] ?? 0;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-text">{item.name}</p>
                    <p className="font-mono text-xs text-muted">
                      {formatIdr(item.unitPrice)} / {item.unitLabel}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => bump(item.id, -1)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-border hover:bg-surface-alt"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-6 text-center font-mono text-sm font-semibold">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => bump(item.id, 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-border hover:bg-surface-alt"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
            {items.length === 0 && (
              <p className="p-4 text-center text-xs text-muted">
                Belum ada item katalog di properti ini. Gunakan Custom Charge di
                bawah.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-alt/40 p-4 space-y-3">
          <p className="text-xs font-semibold tracking-wider text-muted uppercase">
            Atau Tambah Custom Charge Insidental
          </p>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Nama Item Custom"
              placeholder="Geprek / Sabun"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
            <TextField
              label="Harga (IDR)"
              type="number"
              min={0}
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
            />
          </div>
        </div>

        <TextField
          label="Catatan (opsional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        <div className="flex items-center justify-between rounded-xl border border-primary/25 bg-primary-soft/60 px-4 py-3">
          <span className="text-sm font-medium text-text">Total Tagihan Add-on</span>
          <span className="font-mono text-lg font-bold text-primary tabular-nums">
            {formatIdr(subtotal)}
          </span>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            disabled={subtotal < 1 || !propertyId}
            isLoading={mut.isPending}
            onClick={() => mut.mutate()}
          >
            Posting ke Ledger
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

/**
 * Modal Catat Pembayaran — Hybrid Auto-FIFO Live Preview + Manual Override + Overpayment Guard (Tip vs Credit).
 */
export function RecordPaymentModal({
  open,
  tenantId,
  tenantName,
  openCharges,
  onClose,
}: {
  open: boolean;
  tenantId: string;
  tenantName: string;
  openCharges: OpenChargeItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active, properties, activePropertyId } = useWorkspace();
  const [propertyId, setPropertyId] = useState(
    activePropertyId ?? properties[0]?.id ?? '',
  );
  const [amountStr, setAmountStr] = useState('');
  const [method, setMethod] = useState<'QRIS' | 'CASH' | 'BANK_TRANSFER' | 'OTHER'>(
    'QRIS',
  );
  const [externalRef, setExternalRef] = useState('');
  const [mode, setMode] = useState<'AUTO_FIFO' | 'MANUAL'>('AUTO_FIFO');
  const [manualMap, setManualMap] = useState<Record<string, string>>({});
  const [overpayHandling, setOverpayHandling] = useState<'TIP' | 'CREDIT_BALANCE'>(
    'TIP',
  );
  const [notes, setNotes] = useState('');
  const [proofBase64, setProofBase64] = useState<string | undefined>(undefined);
  const [proofName, setProofName] = useState('');

  const amount = Math.max(0, Math.trunc(Number(amountStr) || 0));

  // Live preview alokasi Auto-FIFO
  const fifoPreview = useMemo(() => {
    let rem = amount;
    const rows: Array<{ charge: OpenChargeItem; allocated: number }> = [];
    for (const c of openCharges) {
      if (rem <= 0) break;
      const alloc = Math.min(rem, c.remainingAmount);
      if (alloc > 0) {
        rows.push({ charge: c, allocated: alloc });
        rem -= alloc;
      }
    }
    return { rows, overpayment: rem };
  }, [amount, openCharges]);

  const manualTotal = useMemo(
    () =>
      Object.values(manualMap).reduce(
        (s, v) => s + Math.max(0, Math.trunc(Number(v) || 0)),
        0,
      ),
    [manualMap],
  );

  const overpaymentAmount =
    mode === 'AUTO_FIFO'
      ? fifoPreview.overpayment
      : Math.max(0, amount - manualTotal);

  const mut = useMutation({
    mutationFn: () =>
      recordPaymentApi(active.id, tenantId, {
        propertyId,
        amount,
        method,
        externalRef: externalRef.trim() || undefined,
        allocationMode: mode,
        ...(mode === 'MANUAL'
          ? {
              manualAllocations: Object.entries(manualMap)
                .map(([targetLedgerEntryId, val]) => ({
                  targetLedgerEntryId,
                  amount: Math.trunc(Number(val) || 0),
                }))
                .filter((x) => x.amount > 0),
            }
          : {}),
        ...(overpaymentAmount > 0 ? { overpaymentHandling: overpayHandling } : {}),
        notes: notes.trim() || undefined,
        ...(proofBase64 ? { proofFileBase64: proofBase64 } : {}),
      }),
    onSuccess: (res) => {
      setAmountStr('');
      setExternalRef('');
      setManualMap({});
      setNotes('');
      setProofBase64(undefined);
      setProofName('');
      void qc.invalidateQueries({ queryKey: ['ledger', active.id, tenantId] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      void qc.invalidateQueries({ queryKey: ['payments', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast(`Pembayaran ${res.payment.receiptCode} berhasil dicatat`);
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal mencatat bayar', 'error'),
  });

  return (
    <Modal
      open={open}
      wide
      title={`Catat Pembayaran — ${tenantName}`}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField
            label="Properti Penerima"
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Nominal Bayar (IDR)"
            type="number"
            min={1}
            required
            placeholder="400000"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
          />
          <SelectField
            label="Metode Pembayaran"
            value={method}
            onChange={(e) =>
              setMethod(
                e.target.value as 'QRIS' | 'CASH' | 'BANK_TRANSFER' | 'OTHER',
              )
            }
          >
            <option value="QRIS">QRIS</option>
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="OTHER">Lainnya</option>
          </SelectField>
        </div>

        <div className="flex items-center justify-between border-y border-border py-2.5 text-xs">
          <span className="font-semibold text-muted uppercase">
            Mode Alokasi Tagihan ({openCharges.length} terbuka)
          </span>
          <div className="inline-flex rounded-lg border border-border p-0.5">
            <button
              type="button"
              onClick={() => setMode('AUTO_FIFO')}
              className={`rounded-md px-2.5 py-1 font-medium ${
                mode === 'AUTO_FIFO'
                  ? 'bg-primary text-on-primary'
                  : 'text-muted hover:text-text'
              }`}
            >
              Auto-FIFO (Default)
            </button>
            <button
              type="button"
              onClick={() => setMode('MANUAL')}
              className={`rounded-md px-2.5 py-1 font-medium ${
                mode === 'MANUAL'
                  ? 'bg-primary text-on-primary'
                  : 'text-muted hover:text-text'
              }`}
            >
              Manual Override
            </button>
          </div>
        </div>

        {mode === 'AUTO_FIFO' ? (
          <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-surface-alt/40 p-3 text-xs">
            <p className="font-semibold text-text">
              Pratinjau Alokasi FIFO (Tertua Dilunasi Dulu):
            </p>
            {fifoPreview.rows.length === 0 ? (
              <p className="text-muted">
                Tidak ada tagihan terbuka yang dialokasikan.
              </p>
            ) : (
              fifoPreview.rows.map(({ charge, allocated }) => (
                <div
                  key={charge.ledgerEntryId}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="truncate text-body">
                    #{charge.sequenceNo} {charge.description} (
                    {formatDate(charge.chargeDate)})
                  </span>
                  <span className="font-mono font-semibold text-success tabular-nums">
                    +{formatIdr(allocated)}
                  </span>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-border p-3 text-xs">
            {openCharges.map((c) => (
              <div
                key={c.ledgerEntryId}
                className="flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-text">
                    #{c.sequenceNo} {c.description}
                  </p>
                  <p className="text-muted">
                    Sisa: {formatIdr(c.remainingAmount)}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={c.remainingAmount}
                  placeholder="0"
                  value={manualMap[c.ledgerEntryId] ?? ''}
                  onChange={(e) =>
                    setManualMap((prev) => ({
                      ...prev,
                      [c.ledgerEntryId]: e.target.value,
                    }))
                  }
                  className="h-8 w-28 rounded-md border border-border bg-surface px-2 text-right font-mono"
                />
              </div>
            ))}
          </div>
        )}

        {/* Overpayment Guard — Wajib Pilih Eksplisit */}
        {overpaymentAmount > 0 && (
          <div className="rounded-xl border border-warning-border bg-warning-soft p-3.5 text-xs">
            <p className="font-semibold text-warning">
              Kelebihan Pembayaran Terdeteksi:{' '}
              <span className="font-mono">{formatIdr(overpaymentAmount)}</span>
            </p>
            <p className="mt-0.5 text-body">
              Pilih perlakuan kelebihan dana secara eksplisit:
            </p>
            <div className="mt-2.5 space-y-2">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-text">
                <input
                  type="radio"
                  name="overpayHandling"
                  checked={overpayHandling === 'TIP'}
                  onChange={() => setOverpayHandling('TIP')}
                  className="accent-primary"
                />
                Catat sebagai Lebih Bayar / Tip (Non-Refundable — saldo kembali Rp 0)
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-medium text-text">
                <input
                  type="radio"
                  name="overpayHandling"
                  checked={overpayHandling === 'CREDIT_BALANCE'}
                  onChange={() => setOverpayHandling('CREDIT_BALANCE')}
                  className="accent-primary"
                />
                Simpan sebagai Credit Balance (otomatis memotong tagihan sewa berikutnya)
              </label>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Referensi Mutasi / QRIS (opsional)"
            value={externalRef}
            onChange={(e) => setExternalRef(e.target.value)}
          />
          <TextField
            label="Catatan (opsional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="rounded-xl border border-dashed border-border bg-surface-alt/30 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium text-text">
                Upload Bukti Transfer / Struk QRIS{' '}
                <span className="font-normal text-muted">(Opsional)</span>
              </p>
              <p className="text-muted">
                JPG, PNG, WEBP, atau PDF (maks 5 MB). Terenkripsi per workspace.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {proofName ? (
                <>
                  <span className="max-w-40 truncate font-medium text-primary">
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
                        pushToast('Ukuran bukti transfer maksimal 5 MB', 'error');
                        return;
                      }
                      try {
                        setProofBase64(await fileToDataUrl(file));
                        setProofName(file.name);
                      } catch {
                        pushToast('Gagal membaca file bukti transfer', 'error');
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="submit"
            disabled={amount < 1 || !propertyId}
            isLoading={mut.isPending}
          >
            Simpan Pembayaran
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function DepositModal({
  open,
  tenantId,
  depositHeld,
  canRelease,
  onClose,
}: {
  open: boolean;
  tenantId: string;
  depositHeld: number;
  canRelease: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active, properties, activePropertyId } = useWorkspace();
  const [propertyId, setPropertyId] = useState(
    activePropertyId ?? properties[0]?.id ?? '',
  );
  const [action, setAction] = useState<'collect' | 'apply' | 'refund' | 'forfeit'>(
    'collect',
  );
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'QRIS' | 'BANK_TRANSFER'>('CASH');
  const [notes, setNotes] = useState('');

  const mut = useMutation({
    mutationFn: () =>
      depositActionApi(active.id, tenantId, action, {
        propertyId,
        amount: Number(amount),
        method,
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      setAmount('');
      setNotes('');
      void qc.invalidateQueries({ queryKey: ['ledger', active.id, tenantId] });
      void qc.invalidateQueries({ queryKey: ['deposits', active.id, tenantId] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      pushToast('Transaksi Security Deposit berhasil dicatat');
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  return (
    <Modal open={open} title="Kelola Security Deposit" onClose={onClose}>
      <p className="mb-4 text-xs text-muted">
        Deposit ditahan saat ini:{' '}
        <strong className="font-mono text-text">{formatIdr(depositHeld)}</strong>{' '}
        (terpisah dari pendapatan sewa).
      </p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
      >
        <SelectField
          label="Properti"
          value={propertyId}
          onChange={(e) => setPropertyId(e.target.value)}
        >
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Aksi Deposit"
          value={action}
          onChange={(e) =>
            setAction(
              e.target.value as 'collect' | 'apply' | 'refund' | 'forfeit',
            )
          }
        >
          <option value="collect">Terima Security Deposit Baru</option>
          {canRelease && (
            <>
              <option value="apply">Potong Deposit ke Tagihan Ledger (FIFO)</option>
              <option value="refund">Kembalikan (Refund) Deposit ke Penghuni</option>
              <option value="forfeit">Hanguskan Deposit (Kerusakan / Denda)</option>
            </>
          )}
        </SelectField>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Nominal (IDR)"
            type="number"
            min={1}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <SelectField
            label="Metode"
            value={method}
            onChange={(e) =>
              setMethod(e.target.value as 'CASH' | 'QRIS' | 'BANK_TRANSFER')
            }
          >
            <option value="CASH">Cash</option>
            <option value="QRIS">QRIS</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
          </SelectField>
        </div>
        <TextField
          label="Catatan"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" isLoading={mut.isPending}>
            Simpan
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ReverseEntryModal({
  tenantId,
  entryId,
  description,
  onClose,
}: {
  tenantId: string;
  entryId: string | null;
  description: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { active } = useWorkspace();
  const [reason, setReason] = useState('');

  const mut = useMutation({
    mutationFn: () =>
      reverseLedgerEntryApi(active.id, tenantId, entryId!, reason),
    onSuccess: () => {
      setReason('');
      void qc.invalidateQueries({ queryKey: ['ledger', active.id, tenantId] });
      void qc.invalidateQueries({ queryKey: ['tenants', active.id] });
      void qc.invalidateQueries({ queryKey: ['rentals', active.id] });
      pushToast('Entry berhasil di-reverse (audit trail tetap utuh)');
      onClose();
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal reversal', 'error'),
  });

  return (
    <Modal
      open={Boolean(entryId)}
      title="Void / Reversal Baris Ledger"
      onClose={onClose}
    >
      <p className="mb-3 text-xs text-muted">
        Karena Client Ledger bersifat <strong>immutable</strong>, baris{' '}
        <em>&ldquo;{description}&rdquo;</em> tidak dihapus melainkan dibuatkan
        baris penyeimbang (<code>REVERSAL</code>).
      </p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
      >
        <TextField
          label="Alasan Pembatalan (wajib)"
          required
          minLength={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" variant="danger" isLoading={mut.isPending}>
            Konfirmasi Reversal
          </Button>
        </div>
      </form>
    </Modal>
  );
}
