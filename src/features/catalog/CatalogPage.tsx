import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/SelectField';
import { CategoryBadge } from '@/components/ui/SemanticBadge';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import {
  createCatalogItemApi,
  createRatePlanApi,
  listCatalogItemsApi,
  listRatePlansApi,
  type BillingUnit,
  type CatalogCategory,
} from '@/features/catalog/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { formatIdr } from '@/lib/format';

export function CatalogPage() {
  const qc = useQueryClient();
  const { active, properties, activePropertyId, canManageMaster } =
    useWorkspace();
  const property =
    properties.find((p) => p.id === activePropertyId) ?? properties[0] ?? null;

  const [rpModal, setRpModal] = useState(false);
  const [catModal, setCatModal] = useState(false);

  const [rpName, setRpName] = useState('');
  const [rpUnit, setRpUnit] = useState<BillingUnit>('DAILY');
  const [rpDur, setRpDur] = useState('1');
  const [rpPrice, setRpPrice] = useState('95000');

  const [catName, setCatName] = useState('');
  const [catCategory, setCatCategory] =
    useState<CatalogCategory>('FOOD_AND_BEVERAGE');
  const [catPrice, setCatPrice] = useState('10000');
  const [catLabel, setCatLabel] = useState('pcs');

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
        unitLabel: catLabel,
      }),
    onSuccess: () => {
      setCatModal(false);
      setCatName('');
      void qc.invalidateQueries({
        queryKey: ['catalog-items', active.id, property?.id],
      });
      pushToast('Item katalog ditambahkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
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
              Katalog Jajanan & Layanan ({catalogQ.data?.length ?? 0})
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
                className="flex items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium text-text">{item.name}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <CategoryBadge tone="teal">{item.category}</CategoryBadge>
                    <span className="text-xs text-muted">
                      / {item.unitLabel}
                    </span>
                  </div>
                </div>
                <p className="font-mono font-semibold text-text tabular-nums">
                  {formatIdr(item.unitPrice)}
                </p>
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
            placeholder="Mie Instan / Laundry / Sewa Handuk"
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
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Harga Satuan (IDR)"
              type="number"
              min={0}
              required
              value={catPrice}
              onChange={(e) => setCatPrice(e.target.value)}
            />
            <TextField
              label="Satuan"
              placeholder="pcs / porsi / kg"
              value={catLabel}
              onChange={(e) => setCatLabel(e.target.value)}
            />
          </div>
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
    </div>
  );
}
