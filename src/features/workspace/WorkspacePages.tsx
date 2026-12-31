import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField } from '@/components/ui/SelectField';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import { readAndClearHashToken } from '@/features/auth/api';
import {
  acceptInvitationApi,
  changeMemberAccessApi,
  createInvitationApi,
  createWorkspaceApi,
  listInvitationsApi,
  listMembersApi,
  removeMemberApi,
  revokeInvitationApi,
  updateWorkspaceApi,
  workspacesQuery,
  type WorkspaceRole,
} from '@/features/workspace/api';
import { useWorkspace, WorkspaceProvider } from '@/features/workspace/context';
import { ApiError } from '@/lib/api/errors';
import { formatDate } from '@/lib/format';

export function WorkspaceGate() {
  const qc = useQueryClient();
  const { data: workspaces, isPending } = useQuery(workspacesQuery);
  const [name, setName] = useState('');

  const createMut = useMutation({
    mutationFn: () => createWorkspaceApi(name),
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({ queryKey: workspacesQuery.queryKey });
      pushToast('Workspace berhasil dibuat');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  if (isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-muted">
        Memuat workspace…
      </div>
    );
  }

  if (!workspaces || workspaces.length === 0) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-4">
        <Card className="w-full max-w-md">
          <h1 className="font-display text-xl font-bold">
            Buat Workspace Pertama Anda
          </h1>
          <p className="mt-1 text-sm text-muted">
            Setiap workspace terisolasi penuh untuk bisnis kos/properti Anda
            (mis. &ldquo;Kos Himeka Group&rdquo;).
          </p>
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate();
            }}
          >
            <TextField
              label="Nama Workspace / Usaha"
              placeholder="Kos Himeka"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              type="submit"
              className="w-full"
              isLoading={createMut.isPending}
            >
              Buat Workspace
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <WorkspaceProvider workspaces={workspaces}>
      <Outlet />
    </WorkspaceProvider>
  );
}

export function MembersPage() {
  const qc = useQueryClient();
  const { active, properties, canManageMaster } = useWorkspace();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'staff' | 'viewer'>('staff');
  const [selectedProps, setSelectedProps] = useState<string[]>([]);
  const [lastLink, setLastLink] = useState('');

  const membersQ = useQuery({
    queryKey: ['members', active.id],
    queryFn: () => listMembersApi(active.id),
  });

  const invitesQ = useQuery({
    queryKey: ['invitations', active.id],
    queryFn: () => listInvitationsApi(active.id),
    enabled: canManageMaster,
  });

  const inviteMut = useMutation({
    mutationFn: () =>
      createInvitationApi(active.id, {
        email,
        role,
        assignedPropertyIds:
          role === 'admin' || selectedProps.length === 0 ? null : selectedProps,
      }),
    onSuccess: (res) => {
      setEmail('');
      setSelectedProps([]);
      setLastLink(res.link);
      void qc.invalidateQueries({ queryKey: ['invitations', active.id] });
      pushToast('Undangan dibuat');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal mengundang', 'error'),
  });

  const roleMut = useMutation({
    mutationFn: ({
      userId,
      nextRole,
    }: {
      userId: string;
      nextRole: WorkspaceRole;
    }) => changeMemberAccessApi(active.id, userId, { role: nextRole }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['members', active.id] });
      pushToast('Akses anggota diperbarui');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const removeMut = useMutation({
    mutationFn: (userId: string) => removeMemberApi(active.id, userId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['members', active.id] });
      pushToast('Anggota dikeluarkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => revokeInvitationApi(active.id, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['invitations', active.id] });
      pushToast('Undangan dicabut');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Anggota & Hak Akses</h1>
        <p className="text-sm text-muted">
          Kontrol 4-role RBAC (Owner, Admin, Staff, Viewer) & pembatasan cabang
          properti.
        </p>
      </div>

      {canManageMaster && (
        <Card>
          <h2 className="flex items-center gap-2 font-display text-base font-semibold">
            <UserPlus size={18} className="text-primary" />
            Undang Anggota Baru
          </h2>
          <form
            className="mt-4 grid gap-4 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              inviteMut.mutate();
            }}
          >
            <TextField
              label="Email Anggota"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <SelectField
              label="Role"
              value={role}
              onChange={(e) =>
                setRole(e.target.value as 'admin' | 'staff' | 'viewer')
              }
            >
              {active.role === 'owner' && <option value="admin">Admin (Manager)</option>}
              <option value="staff">Staff (Front Desk / Kasir)</option>
              <option value="viewer">Viewer (Akuntan Read-Only)</option>
            </SelectField>
            <div className="flex items-end">
              <Button
                type="submit"
                className="w-full"
                isLoading={inviteMut.isPending}
              >
                Buat Undangan
              </Button>
            </div>
          </form>

          {role !== 'admin' && properties.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-muted">
                Batasi Akses Properti (kosongkan = semua properti):
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {properties.map((p) => {
                  const checked = selectedProps.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        checked
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-surface text-body'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedProps((prev) =>
                            e.target.checked
                              ? [...prev, p.id]
                              : prev.filter((id) => id !== p.id),
                          )
                        }
                      />
                      {p.name} ({p.code})
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {lastLink && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-primary-soft/60 p-3 text-xs">
              <span className="font-mono break-all text-text">{lastLink}</span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(lastLink);
                  pushToast('Link undangan disalin');
                }}
              >
                <Copy size={14} /> Salin Link
              </Button>
            </div>
          )}
        </Card>
      )}

      <Card>
        <h2 className="font-display text-base font-semibold">
          Daftar Anggota ({membersQ.data?.members.length ?? 0})
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted uppercase">
              <tr>
                <th className="pb-2 pr-4">Nama</th>
                <th className="pb-2 pr-4">Email</th>
                <th className="pb-2 pr-4">Role</th>
                <th className="pb-2 pr-4">Akses Properti</th>
                <th className="pb-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(membersQ.data?.members ?? []).map((m) => (
                <tr key={m.userId}>
                  <td className="py-3 pr-4 font-medium">{m.name}</td>
                  <td className="py-3 pr-4 text-muted">{m.email}</td>
                  <td className="py-3 pr-4">
                    {active.role === 'owner' && m.role !== 'owner' ? (
                      <select
                        value={m.role}
                        onChange={(e) =>
                          roleMut.mutate({
                            userId: m.userId,
                            nextRole: e.target.value as WorkspaceRole,
                          })
                        }
                        className="rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                      >
                        <option value="admin">admin</option>
                        <option value="staff">staff</option>
                        <option value="viewer">viewer</option>
                      </select>
                    ) : (
                      <StatusBadge
                        tone={m.role === 'owner' ? 'primary' : 'neutral'}
                      >
                        {m.role}
                      </StatusBadge>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-muted">
                    {m.assignedPropertyIds === null
                      ? 'Semua Properti'
                      : `${m.assignedPropertyIds.length} Properti Terbatas`}
                  </td>
                  <td className="py-3 text-right">
                    {canManageMaster && m.role !== 'owner' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => removeMut.mutate(m.userId)}
                      >
                        <Trash2 size={14} className="text-danger" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {canManageMaster && (invitesQ.data?.invitations.length ?? 0) > 0 && (
        <Card>
          <h2 className="font-display text-base font-semibold">
            Undangan Aktif
          </h2>
          <div className="mt-3 divide-y divide-border text-sm">
            {invitesQ.data!.invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div>
                  <p className="font-medium">{inv.email}</p>
                  <p className="text-xs text-muted">
                    Role: {inv.role} • Berlaku hingga {formatDate(inv.expiresAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => revokeMut.mutate(inv.id)}
                >
                  Cabut
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export function AcceptInvitePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [token] = useState(() => readAndClearHashToken());
  const [error, setError] = useState('');

  const mut = useMutation({
    mutationFn: () => acceptInvitationApi(token),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: workspacesQuery.queryKey });
      pushToast('Berhasil bergabung ke workspace');
      navigate('/', { replace: true });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : 'Undangan tidak valid'),
  });

  return (
    <Card>
      <h1 className="font-display text-xl font-bold">Undangan Workspace</h1>
      <p className="mt-1 text-sm text-muted">
        Klik tombol di bawah untuk menerima undangan bergabung ke workspace
        BizzLab Tenant.
      </p>
      {error && <p className="mt-3 text-xs text-danger">{error}</p>}
      <div className="mt-5 flex gap-3">
        <Button
          disabled={!token}
          isLoading={mut.isPending}
          onClick={() => mut.mutate()}
        >
          Terima Undangan
        </Button>
        <Link to="/">
          <Button variant="secondary">Kembali</Button>
        </Link>
      </div>
    </Card>
  );
}

export function SettingsPage() {
  const qc = useQueryClient();
  const { active, canManageMaster } = useWorkspace();
  const [name, setName] = useState(active.name);
  const [newWsName, setNewWsName] = useState('');

  const updateMut = useMutation({
    mutationFn: () => updateWorkspaceApi(active.id, name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: workspacesQuery.queryKey });
      pushToast('Nama workspace diperbarui');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const createMut = useMutation({
    mutationFn: () => createWorkspaceApi(newWsName),
    onSuccess: () => {
      setNewWsName('');
      void qc.invalidateQueries({ queryKey: workspacesQuery.queryKey });
      pushToast('Workspace baru dibuat');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Pengaturan Workspace</h1>
        <p className="text-sm text-muted">
          Slug terisolasi: <span className="font-mono">{active.slug}</span>
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-base font-semibold">
            Identitas Workspace Aktif
          </h2>
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              updateMut.mutate();
            }}
          >
            <TextField
              label="Nama Workspace"
              disabled={!canManageMaster}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {canManageMaster && (
              <Button type="submit" isLoading={updateMut.isPending}>
                Simpan Perubahan
              </Button>
            )}
          </form>
        </Card>

        <Card>
          <h2 className="font-display text-base font-semibold">
            Buat Workspace Terisolasi Baru
          </h2>
          <p className="mt-1 text-xs text-muted">
            Untuk memisahkan entitas bisnis/klien yang sepenuhnya berbeda.
          </p>
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate();
            }}
          >
            <TextField
              label="Nama Workspace Baru"
              required
              minLength={2}
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              isLoading={createMut.isPending}
            >
              Buat Workspace Baru
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
