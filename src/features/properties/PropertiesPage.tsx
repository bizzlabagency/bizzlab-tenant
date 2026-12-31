import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/SelectField';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import {
  createPropertyApi,
  createRoomApi,
  createRoomTypeApi,
  listRoomsApi,
  listRoomTypesApi,
  updatePropertyApi,
} from '@/features/properties/api';
import { useWorkspace } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { roomStatusTone } from '@/lib/semantic-badges';

export function PropertiesPage() {
  const qc = useQueryClient();
  const { active, properties, activePropertyId, setActivePropertyId, canManageMaster } =
    useWorkspace();
  const selectedProp =
    properties.find((p) => p.id === activePropertyId) ?? properties[0] ?? null;

  const [propModal, setPropModal] = useState(false);
  const [rtModal, setRtModal] = useState(false);
  const [roomModal, setRoomModal] = useState(false);

  // Form states
  const [pName, setPName] = useState('');
  const [pCode, setPCode] = useState('');
  const [pAddr, setPAddr] = useState('');
  const [pCheckIn, setPCheckIn] = useState('14:00');
  const [pCheckOut, setPCheckOut] = useState('12:00');

  const [rtName, setRtName] = useState('');
  const [rtFacilities, setRtFacilities] = useState('');

  const [rCode, setRCode] = useState('');
  const [rName, setRName] = useState('');
  const [rFloor, setRFloor] = useState('1');
  const [rTypeId, setRTypeId] = useState('');

  const roomTypesQ = useQuery({
    queryKey: ['room-types', active.id, selectedProp?.id],
    queryFn: () => listRoomTypesApi(active.id, selectedProp!.id),
    enabled: Boolean(selectedProp),
  });

  const roomsQ = useQuery({
    queryKey: ['rooms', active.id, selectedProp?.id],
    queryFn: () => listRoomsApi(active.id, selectedProp!.id),
    enabled: Boolean(selectedProp),
  });

  const createPropMut = useMutation({
    mutationFn: () =>
      createPropertyApi(active.id, {
        name: pName,
        code: pCode.toUpperCase(),
        address: pAddr,
        settings: {
          defaultCheckInTime: pCheckIn,
          defaultCheckOutTime: pCheckOut,
        },
      }),
    onSuccess: (res) => {
      setPropModal(false);
      setPName('');
      setPCode('');
      setPAddr('');
      void qc.invalidateQueries({ queryKey: ['properties', active.id] });
      setActivePropertyId(res.property.id);
      pushToast(`Properti ${res.property.name} berhasil ditambahkan`);
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const toggleDebtPolicyMut = useMutation({
    mutationFn: (allow: boolean) =>
      updatePropertyApi(active.id, selectedProp!.id, {
        settings: { allowStaffCheckOutWithDebt: allow },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['properties', active.id] });
      pushToast('Kebijakan properti diperbarui');
    },
  });

  const createRtMut = useMutation({
    mutationFn: () =>
      createRoomTypeApi(active.id, selectedProp!.id, {
        name: rtName,
        facilities: rtFacilities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      setRtModal(false);
      setRtName('');
      setRtFacilities('');
      void qc.invalidateQueries({
        queryKey: ['room-types', active.id, selectedProp?.id],
      });
      pushToast('Tipe kamar ditambahkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const createRoomMut = useMutation({
    mutationFn: () =>
      createRoomApi(active.id, selectedProp!.id, {
        roomCode: rCode.toUpperCase(),
        name: rName,
        floor: rFloor,
        roomTypeId: rTypeId || null,
      }),
    onSuccess: () => {
      setRoomModal(false);
      setRCode('');
      setRName('');
      void qc.invalidateQueries({
        queryKey: ['rooms', active.id, selectedProp?.id],
      });
      pushToast('Unit kamar ditambahkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Properti & Kamar</h1>
          <p className="text-sm text-muted">
            Kelola cabang properti, tipe kamar, unit kamar, dan kebijakan
            operasional.
          </p>
        </div>
        {canManageMaster && (
          <Button onClick={() => setPropModal(true)}>
            <Plus size={16} /> Tambah Properti
          </Button>
        )}
      </div>

      {properties.length === 0 ? (
        <EmptyState
          title="Belum ada properti terdaftar"
          description="Buat properti pertama Anda (mis. Kos Himeka 1) untuk mulai menambahkan kamar dan tarif sewa."
          action={
            canManageMaster ? (
              <Button onClick={() => setPropModal(true)}>
                <Plus size={16} /> Buat Properti Pertama
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {properties.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePropertyId(p.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                  selectedProp?.id === p.id
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border bg-surface text-body hover:bg-surface-alt'
                }`}
              >
                <Building2 size={15} />
                <span>{p.name}</span>
                <span className="font-mono text-xs opacity-70">{p.code}</span>
              </button>
            ))}
          </div>

          {selectedProp && (
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-1">
                <h2 className="font-display text-base font-semibold">
                  Kebijakan {selectedProp.name}
                </h2>
                <dl className="mt-4 space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted">Kode</dt>
                    <dd className="font-mono font-medium">{selectedProp.code}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Check-in / Out Default</dt>
                    <dd className="font-mono">
                      {selectedProp.settings.defaultCheckInTime} /{' '}
                      {selectedProp.settings.defaultCheckOutTime}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Grace Period</dt>
                    <dd>{selectedProp.settings.lateCheckoutGraceMinutes} menit</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Turnover Buffer</dt>
                    <dd>
                      {selectedProp.settings.defaultTurnoverBufferMinutes} menit
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 border-t border-border pt-4">
                  <label className="flex items-start gap-2.5 text-xs text-body">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      disabled={!canManageMaster || toggleDebtPolicyMut.isPending}
                      checked={selectedProp.settings.allowStaffCheckOutWithDebt}
                      onChange={(e) =>
                        toggleDebtPolicyMut.mutate(e.target.checked)
                      }
                    />
                    <span>
                      Izinkan <strong>Staff</strong> melakukan check-out saat
                      penghuni masih memiliki tunggakan (*Open Tab*)
                    </span>
                  </label>
                </div>

                <div className="mt-5 border-t border-border pt-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
                      Tipe Kamar ({roomTypesQ.data?.length ?? 0})
                    </h3>
                    {canManageMaster && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setRtModal(true)}
                      >
                        <Plus size={14} /> Tipe
                      </Button>
                    )}
                  </div>
                  <div className="mt-3 space-y-2">
                    {(roomTypesQ.data ?? []).map((rt) => (
                      <div
                        key={rt.id}
                        className="rounded-lg border border-border bg-surface-alt/50 px-3 py-2 text-xs"
                      >
                        <p className="font-medium text-text">{rt.name}</p>
                        {rt.facilities.length > 0 && (
                          <p className="mt-0.5 text-muted">
                            {rt.facilities.join(' • ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </Card>

              <Card className="lg:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold">
                    Daftar Unit Kamar ({roomsQ.data?.length ?? 0})
                  </h2>
                  {canManageMaster && (
                    <Button size="sm" onClick={() => setRoomModal(true)}>
                      <Plus size={14} /> Tambah Kamar
                    </Button>
                  )}
                </div>

                {(roomsQ.data?.length ?? 0) === 0 ? (
                  <div className="mt-4">
                    <EmptyState
                      title="Belum ada unit kamar"
                      description="Tambahkan kamar seperti K001, K002, dst. untuk mulai mencatat transaksi sewa."
                    />
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border text-xs text-muted uppercase">
                        <tr>
                          <th className="pb-2 pr-3">Kode</th>
                          <th className="pb-2 pr-3">Nama Kamar</th>
                          <th className="pb-2 pr-3">Lantai</th>
                          <th className="pb-2 pr-3">Tipe</th>
                          <th className="pb-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {(roomsQ.data ?? []).map((r) => {
                          const rt = roomTypesQ.data?.find(
                            (t) => t.id === r.roomTypeId,
                          );
                          return (
                            <tr key={r.id}>
                              <td className="py-3 pr-3 font-mono font-semibold text-primary">
                                {r.roomCode}
                              </td>
                              <td className="py-3 pr-3 font-medium">{r.name}</td>
                              <td className="py-3 pr-3 text-muted">
                                {r.floor || '—'}
                              </td>
                              <td className="py-3 pr-3 text-muted">
                                {rt?.name ?? 'Umum'}
                              </td>
                              <td className="py-3">
                                <StatusBadge
                                  tone={roomStatusTone(r.operationalStatus)}
                                >
                                  {r.operationalStatus}
                                </StatusBadge>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      <Modal
        open={propModal}
        title="Tambah Properti Baru"
        onClose={() => setPropModal(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createPropMut.mutate();
          }}
        >
          <TextField
            label="Nama Properti"
            placeholder="Kos Himeka 1"
            required
            value={pName}
            onChange={(e) => setPName(e.target.value)}
          />
          <TextField
            label="Kode Properti"
            placeholder="HMK1"
            required
            value={pCode}
            onChange={(e) => setPCode(e.target.value.toUpperCase())}
          />
          <TextField
            label="Alamat"
            value={pAddr}
            onChange={(e) => setPAddr(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Jam Check-in Default"
              placeholder="18:00"
              value={pCheckIn}
              onChange={(e) => setPCheckIn(e.target.value)}
            />
            <TextField
              label="Jam Check-out Default"
              placeholder="18:00"
              value={pCheckOut}
              onChange={(e) => setPCheckOut(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPropModal(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createPropMut.isPending}>
              Simpan Properti
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={rtModal}
        title="Tambah Tipe Kamar"
        onClose={() => setRtModal(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createRtMut.mutate();
          }}
        >
          <TextField
            label="Nama Tipe Kamar"
            placeholder="Standard AC"
            required
            value={rtName}
            onChange={(e) => setRtName(e.target.value)}
          />
          <TextField
            label="Fasilitas (pisahkan koma)"
            placeholder="AC, Wi-Fi, Kamar Mandi Dalam"
            value={rtFacilities}
            onChange={(e) => setRtFacilities(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRtModal(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createRtMut.isPending}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={roomModal}
        title="Tambah Unit Kamar"
        onClose={() => setRoomModal(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createRoomMut.mutate();
          }}
        >
          <TextField
            label="Kode Kamar"
            placeholder="K001"
            required
            value={rCode}
            onChange={(e) => setRCode(e.target.value.toUpperCase())}
          />
          <TextField
            label="Nama Kamar"
            placeholder="Kamar 001"
            required
            value={rName}
            onChange={(e) => setRName(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Lantai"
              value={rFloor}
              onChange={(e) => setRFloor(e.target.value)}
            />
            <SelectField
              label="Tipe Kamar"
              value={rTypeId}
              onChange={(e) => setRTypeId(e.target.value)}
            >
              <option value="">Umum</option>
              {(roomTypesQ.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRoomModal(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createRoomMut.isPending}>
              Simpan Kamar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
