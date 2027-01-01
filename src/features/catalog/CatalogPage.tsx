import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Plus } from 'lucide-react';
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
  createCatalogItemApi,
  createRatePlanApi,
  listCatalogItemsApi,
  listRatePlansApi,
  type BillingUnit,
  type CatalogCategory,
  type CatalogItem,
} from '@/features/catalog/api';
import {
  adjustCatalogStockApi,
  listStockMovementsApi,
  type ExpenseMethod,
} from '@/features/release2/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { formatDateTime, formatIdr } from '@/lib/format';

export function CatalogPage() {
  const qc = useQueryClient();
  const { active, properties, activePropertyId, canManageMaster, canOperate } =
    useWorkspace();
  const property =
    properties.find((p) => p.id === activePropertyId) ?? properties[0] ?? null;

  const [rpModal, setRpModal] = useState(false);
  const [catModal, setCatModal] = useState(false);
  const [stockTarget, setStockTarget] = useState<CatalogItem | null>(null);

  const [rpName, setRpName] = useState('');
  const [rpUnit, setRpUnit] = useState<BillingUnit>('DAILY');
  const [rpDur, setRpDur] = useState('1');
  const [rpPrice, setRpPrice] = useState('95000');

  const [catName, setCatName] = useState('');
  const [catCategory, setCatCategory] =
    useState<CatalogCategory>('FOOD_AND_BEVERAGE');
  const [catPrice, setCatPrice] = useState('10000');
  const [catCost, setCatCost] = useState('0');
  const [catLabel, setCatLabel] = useState('pcs');
  const [catTrackStock, setCatTrackStock] = useState(false);
  const [catInitStock, setCatInitStock] = useState('0');
  const [catLowThreshold, setCatLowThreshold] = useState('5');

  // Stock modal state
  const [stkType, setStkType] = useState<'RESTOCK' | 'ADJUSTMENT'>('RESTOCK');
  const [stkDelta, setStkDelta] = useState('10');
  const [stkUnitCost, setStkUnitCost] = useState('0');
  const [stkRecordExp, setStkRecordExp] = useState(false);
  const [stkMethod, setStkMethod] = useState<ExpenseMethod>('CASH');
  const [stkVendor, setStkVendor] = useState('');
  const [stkNotes, setStkNotes] = useState('');

  const ratePlansQ = useQuery({
    queryKey: ['rate-plans', active.id, property?.id],
    queryFn: () => listRatePlansApi(active.id, property!.id),
    enabled: Boolean(property),
  });

  const catalogQ = useQuery({
    queryKey: ['catalog-items', active.id, property?.id],
    queryFn: () => listCatalogItemsApi(active.id, property!.id),
    enabled: Boolean(property),
  });

  const movementsQ = useQuery({
    queryKey: ['stock-movements', active.id, property?.id, stockTarget?.id],
    queryFn: () =>
      listStockMovementsApi(active.id, property!.id, stockTarget!.id),
    enabled: Boolean(property && stockTarget),
  });

  const createRpMut = useMutation({
    mutationFn: () =>
      createRatePlanApi(active.id, property!.id, {
        scope: 'PROPERTY',
        name: rpName,
        billingUnit: rpUnit,
        durationValue: Number(rpDur) || 1,
        basePrice: Number(rpPrice) || 0,
      }),
    onSuccess: () => {
      setRpModal(false);
      setRpName('');
      void qc.invalidateQueries({
        queryKey: ['rate-plans', active.id, property?.id],
      });
      pushToast('Paket tarif ditambahkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const createCatMut = useMutation({
    mutationFn: () =>
      createCatalogItemApi(active.id, property!.id, {
        name: catName,
        category: catCategory,
        unitPrice: Number(catPrice) || 0,
        costPrice: Number(catCost) || 0,
        unitLabel: catLabel,
        trackStock: catTrackStock,
        stockQuantity: catTrackStock ? Number(catInitStock) || 0 : 0,
        lowStockThreshold: Number(catLowThreshold) || 5,
      }),
    onSuccess: () => {
      setCatModal(false);
      setCatName('');
      setCatCost('0');
      setCatTrackStock(false);
      setCatInitStock('0');
      void qc.invalidateQueries({
        queryKey: ['catalog-items', active.id, property?.id],
      });
      void qc.invalidateQueries({ queryKey: ['notifications', active.id] });
      pushToast('Item katalog ditambahkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const adjustStockMut = useMutation({
    mutationFn: () =>
      adjustCatalogStockApi(active.id, property!.id, stockTarget!.id, {
        movementType: stkType,
        quantityDelta: Number(stkDelta) || 0,
        unitCost: Number(stkUnitCost) || 0,
        recordAsExpense: stkType === 'RESTOCK' ? stkRecordExp : false,
        expenseMethod: stkMethod,
        vendor: stkVendor || undefined,
        notes: stkNotes || undefined,
      }),
    onSuccess: (res) => {
      setStockTarget(null);
      setStkNotes('');
      setStkVendor('');
      void qc.invalidateQueries({
        queryKey: ['catalog-items', active.id, property?.id],
      });
      void qc.invalidateQueries({ queryKey: ['notifications', active.id] });
      void qc.invalidateQueries({ queryKey: ['expenses', active.id] });
      void qc.invalidateQueries({ queryKey: ['expenses-summary', active.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard', active.id] });
      pushToast(
        res.expense
          ? `Stok diperbarui & tercatat pengeluaran ${res.expense.expenseCode}`
          : 'Stok berhasil diperbarui',
      );
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal memperbarui stok',
        'error',
      ),
  });

  if (!property) {
    return (
      <EmptyState
        title="Belum ada properti"
        description="Buat properti terlebih dahulu di menu Properti & Kamar sebelum mengatur tarif dan katalog."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">
          Tarif Sewa & Katalog Add-On
        </h1>
        <p className="text-sm text-muted">
          Properti aktif: <strong>{property.name}</strong>. Perubahan harga hanya
          berlaku untuk transaksi baru (histori terkunci snapshot).
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">
              Configurable Rate Plans ({ratePlansQ.data?.length ?? 0})
            </h2>
            {canManageMaster && (
              <Button size="sm" onClick={() => setRpModal(true)}>
                <Plus size={14} /> Tarif Baru
              </Button>
            )}
          </div>

          <div className="mt-4 divide-y divide-border text-sm">
            {(ratePlansQ.data ?? []).map((rp) => (
              <div
                key={rp.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium text-text">{rp.name}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <CategoryBadge tone="primary">
                      {rp.billingUnit} ({rp.durationValue})
                    </CategoryBadge>
                    <span className="text-xs text-muted">
                      Scope: {rp.scope}
                    </span>
                  </div>
                </div>
                <p className="font-mono font-semibold text-text tabular-nums">
                  {formatIdr(rp.basePrice)}
                </p>
              </div>
            ))}
            {(ratePlansQ.data?.length ?? 0) === 0 && (
              <p className="py-6 text-center text-xs text-muted">
                Belum ada paket tarif (mis. Solo Rp 95.000, Sleepover Rp 80.000,
                Transit 3 Jam, Bulanan).
              </p>
            )}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">
              Katalog Jajanan & Inventori ({catalogQ.data?.length ?? 0})
            </h2>
            {canManageMaster && (
              <Button size="sm" onClick={() => setCatModal(true)}>
                <Plus size={14} /> Item Baru
              </Button>
            )}
          </div>

          <div className="mt-4 divide-y divide-border text-sm">
            {(catalogQ.data ?? []).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium text-text">{item.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <CategoryBadge tone="teal">{item.category}</CategoryBadge>
                    <span className="text-xs text-muted">
                      / {item.unitLabel}
                    </span>
                    {item.trackStock && (
                      <StatusBadge
                        tone={
                          item.stockQuantity === 0
                            ? 'danger'
                            : item.isLowStock
                              ? 'warning'
                              : 'success'
                        }
                      >
                        Stok: {item.stockQuantity} {item.unitLabel}
                      </StatusBadge>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <p className="font-mono font-semibold text-text tabular-nums">
                      {formatIdr(item.unitPrice)}
                    </p>
                    {item.costPrice > 0 && (
                      <p className="text-[11px] text-muted">
                        HPP: {formatIdr(item.costPrice)}
                      </p>
                    )}
                  </div>
                  {item.trackStock && canOperate && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setStockTarget(item);
                        setStkType('RESTOCK');
                        setStkDelta('10');
                        setStkUnitCost(String(item.costPrice || 0));
                        setStkRecordExp(false);
                      }}
                    >
                      <Boxes size={13} /> Stok
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {(catalogQ.data?.length ?? 0) === 0 && (
              <p className="py-6 text-center text-xs text-muted">
                Tambahkan makanan, minuman, laundry, sabun, atau sewa handuk
                untuk Mini-POS Client Ledger.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Modal Tambah Rate Plan */}
      <Modal
        open={rpModal}
        title="Tambah Paket Tarif (Rate Plan)"
        onClose={() => setRpModal(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createRpMut.mutate();
          }}
        >
          <TextField
            label="Nama Paket Tarif"
            placeholder="Solo / Sleepover / Transit 3 Jam / Bulanan AC"
            required
            value={rpName}
            onChange={(e) => setRpName(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Unit Durasi"
              value={rpUnit}
              onChange={(e) => setRpUnit(e.target.value as BillingUnit)}
            >
              <option value="HOURLY">Hourly (Per Jam)</option>
              <option value="DAILY">Daily (Harian / Malam)</option>
              <option value="MONTHLY">Monthly (Bulanan)</option>
              <option value="CUSTOM">Custom (Paket Bebas)</option>
            </SelectField>
            <TextField
              label="Durasi per Paket"
              type="number"
              min={1}
              required
              value={rpDur}
              onChange={(e) => setRpDur(e.target.value)}
            />
          </div>
          <TextField
            label="Harga Dasar (IDR)"
            type="number"
            min={0}
            required
            value={rpPrice}
            onChange={(e) => setRpPrice(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRpModal(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createRpMut.isPending}>
              Simpan Tarif
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah Catalog Item */}
      <Modal
        open={catModal}
        title="Tambah Item Katalog Add-On"
        onClose={() => setCatModal(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createCatMut.mutate();
          }}
        >
          <TextField
            label="Nama Produk / Layanan"
            placeholder="Mie Instan / Air Mineral / Laundry / Sewa Handuk"
            required
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
          />
          <SelectField
            label="Kategori"
            value={catCategory}
            onChange={(e) => setCatCategory(e.target.value as CatalogCategory)}
          >
            <option value="FOOD_AND_BEVERAGE">Food & Beverage</option>
            <option value="TOILETRIES">Toiletries</option>
            <option value="LAUNDRY">Laundry</option>
            <option value="RENTAL_ITEM">Rental Item (Handuk, dll.)</option>
            <option value="OTHER">Other</option>
          </SelectField>
          <div className="grid grid-cols-3 gap-3">
            <TextField
              label="Harga Jual (IDR)"
              type="number"
              min={0}
              required
              value={catPrice}
              onChange={(e) => setCatPrice(e.target.value)}
            />
            <TextField
              label="HPP / Beli (IDR)"
              type="number"
              min={0}
              value={catCost}
              onChange={(e) => setCatCost(e.target.value)}
            />
            <TextField
              label="Satuan"
              placeholder="pcs / botol"
              value={catLabel}
              onChange={(e) => setCatLabel(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-text">
            <input
              type="checkbox"
              className="accent-primary"
              checked={catTrackStock}
              onChange={(e) => setCatTrackStock(e.target.checked)}
            />
            Aktifkan Pelacakan Stok Inventori (auto-potong saat penjualan)
          </label>

          {catTrackStock && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface-alt/40 p-3">
              <TextField
                label="Stok Awal"
                type="number"
                min={0}
                value={catInitStock}
                onChange={(e) => setCatInitStock(e.target.value)}
              />
              <TextField
                label="Ambang Stok Menipis"
                type="number"
                min={0}
                value={catLowThreshold}
                onChange={(e) => setCatLowThreshold(e.target.value)}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCatModal(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createCatMut.isPending}>
              Simpan Item
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Kelola Stok (Restock / Adjustment + History) */}
      <Modal
        open={Boolean(stockTarget)}
        title={`Kelola Stok — ${stockTarget?.name ?? ''}`}
        onClose={() => setStockTarget(null)}
      >
        {stockTarget && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface-alt/50 p-3 text-sm">
              <span className="text-muted">Stok Saat Ini</span>
              <span className="font-mono text-base font-bold text-text tabular-nums">
                {stockTarget.stockQuantity} {stockTarget.unitLabel}
              </span>
            </div>

            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                adjustStockMut.mutate();
              }}
            >
              <div className="grid grid-cols-2 gap-3">
                <SelectField
                  label="Jenis Mutasi"
                  value={stkType}
                  onChange={(e) =>
                    setStkType(e.target.value as 'RESTOCK' | 'ADJUSTMENT')
                  }
                >
                  <option value="RESTOCK">Restock (Tambah Stok)</option>
                  {canManageMaster && (
                    <option value="ADJUSTMENT">
                      Opname / Penyesuaian (+/-)
                    </option>
                  )}
                </SelectField>

                <TextField
                  label="Jumlah (+/-)"
                  type="number"
                  required
                  value={stkDelta}
                  onChange={(e) => setStkDelta(e.target.value)}
                />
              </div>

              {stkType === 'RESTOCK' && (
                <div className="space-y-3 rounded-lg border border-border bg-surface-alt/30 p-3">
                  <TextField
                    label="Harga Beli per Unit (IDR)"
                    type="number"
                    min={0}
                    value={stkUnitCost}
                    onChange={(e) => setStkUnitCost(e.target.value)}
                  />
                  <label className="flex items-center gap-2 text-xs font-medium text-text">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={stkRecordExp}
                      onChange={(e) => setStkRecordExp(e.target.checked)}
                    />
                    Catat otomatis sebagai Pengeluaran Belanja Stok (
                    {formatIdr(
                      Math.max(0, Number(stkDelta) || 0) *
                        Math.max(0, Number(stkUnitCost) || 0),
                    )}
                    )
                  </label>
                  {stkRecordExp && (
                    <div className="grid grid-cols-2 gap-3">
                      <SelectField
                        label="Metode Bayar"
                        value={stkMethod}
                        onChange={(e) =>
                          setStkMethod(e.target.value as ExpenseMethod)
                        }
                      >
                        <option value="CASH">Cash</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="QRIS">QRIS</option>
                      </SelectField>
                      <TextField
                        label="Vendor / Toko"
                        placeholder="Agen / Grosir"
                        value={stkVendor}
                        onChange={(e) => setStkVendor(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}

              <TextField
                label="Catatan Mutasi (Opsional)"
                placeholder="Restock mingguan / rusak / opname"
                value={stkNotes}
                onChange={(e) => setStkNotes(e.target.value)}
              />

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  variant="secondary"
                  onClick={() => setStockTarget(null)}
                >
                  Tutup
                </Button>
                <Button type="submit" isLoading={adjustStockMut.isPending}>
                  Simpan Mutasi Stok
                </Button>
              </div>
            </form>

            {/* Riwayat Mutasi Stok */}
            <div className="border-t border-border pt-3">
              <p className="text-xs font-semibold text-muted uppercase">
                Riwayat Mutasi Terbaru
              </p>
              <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs">
                {(movementsQ.data ?? []).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded border border-border/60 px-2.5 py-1.5"
                  >
                    <div>
                      <span className="font-semibold text-text">
                        {m.movementType}
                      </span>{' '}
                      <span className="text-muted">
                        ({m.createdAt ? formatDateTime(m.createdAt) : '—'})
                      </span>
                      {m.notes && (
                        <p className="text-[11px] text-muted">{m.notes}</p>
                      )}
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <span
                        className={
                          m.quantityDelta > 0
                            ? 'font-semibold text-success'
                            : 'font-semibold text-danger'
                        }
                      >
                        {m.quantityDelta > 0
                          ? `+${m.quantityDelta}`
                          : m.quantityDelta}
                      </span>
                      <p className="text-[11px] text-muted">
                        Akhir: {m.stockAfter}
                      </p>
                    </div>
                  </div>
                ))}
                {(movementsQ.data?.length ?? 0) === 0 && (
                  <p className="py-3 text-center text-muted">
                    Belum ada riwayat mutasi stok.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
