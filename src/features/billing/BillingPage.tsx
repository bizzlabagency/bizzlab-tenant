import { useQuery } from '@tanstack/react-query';
import {
  Check,
  Crown,
  MessageCircle,
  Palette,
  Sparkles,
  X as XIcon,
} from 'lucide-react';
import { Link } from 'react-router';

import { ThemeSelector } from '@/components/theme/ThemeSelector';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/SemanticBadge';
import { currentUserQuery } from '@/features/auth/api';
import { getWorkspaceBillingApi } from '@/features/billing/api';
import { useWorkspace } from '@/features/workspace/context';
import { formatDate, formatIdr } from '@/lib/format';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

function UsageBar({
  label,
  current,
  limit,
}: {
  label: string;
  current: number;
  limit: number | null;
}) {
  const pct = limit ? Math.min(100, Math.round((current / limit) * 100)) : 12;
  const nearLimit = limit !== null && current >= limit;

  return (
    <div className="rounded-xl border border-border bg-surface-alt/40 p-3.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-muted">{label}</span>
        <span
          className={`font-mono font-semibold ${
            nearLimit ? 'text-danger' : 'text-text'
          }`}
        >
          {current} / {limit === null ? '∞' : limit}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-border">
        <div
          className={`h-full rounded-full transition-all ${
            nearLimit ? 'bg-danger' : 'bg-primary'
          }`}
          style={{ width: `${limit === null ? 100 : pct}%` }}
        />
      </div>
    </div>
  );
}

const COMPARISON_ROWS: Array<{
  feature: string;
  free: string | boolean;
  pro: string | boolean;
}> = [
  { feature: 'Workspace Terisolasi per Akun', free: '1 Workspace', pro: 'Hingga 50 Workspace' },
  { feature: 'Properti / Cabang Kos', free: '1 Properti', pro: 'Unlimited' },
  { feature: 'Kamar Aktif per Workspace', free: 'Maks. 10 Kamar', pro: 'Unlimited' },
  { feature: 'Anggota Tim (Admin / Staff / Viewer)', free: '1 User (Owner)', pro: 'Unlimited + Property Scope' },
  { feature: 'Tema Tampilan BizzLab', free: 'Default Light', pro: 'Light + 4 Tema Pro (Dark, Executive, Obsidian Gold, Aurora)' },
  { feature: 'Transaksi Sewa & Client Ledger (Auto-FIFO)', free: true, pro: true },
  { feature: 'Deposit, Add-on Jajanan & Pengeluaran Dasar', free: true, pro: true },
  { feature: 'Invoice, Kwitansi & Statement PDF', free: 'Dengan watermark', pro: 'Bersih tanpa watermark' },
  { feature: 'Export CSV (UTF-8 BOM)', free: true, pro: true },
  { feature: 'Import & Export Excel Multi-Sheet (.xlsx)', free: false, pro: true },
  { feature: 'Upload Bukti Transfer & Nota Terenkripsi', free: false, pro: true },
  { feature: 'PII Vault (KTP AES-256-GCM + /daftar-pribadi)', free: false, pro: true },
  { feature: 'Laporan P&L Lengkap & Analitik Okupansi', free: false, pro: true },
  { feature: 'Manajemen Stok Katalog & Restock-to-Expense', free: false, pro: true },
  { feature: 'Tagihan Bulanan Otomatis (Auto-Renew)', free: false, pro: true },
];

export function BillingPage() {
  const { active } = useWorkspace();
  const { data: user } = useQuery(currentUserQuery);
  const billingQ = useQuery({
    queryKey: ['billing', active.id],
    queryFn: () => getWorkspaceBillingApi(active.id),
  });

  const data = billingQ.data;
  const isPro = (data?.account.plan ?? user?.plan) === 'pro';
  const wsIsPro = data?.workspaceOwner.plan === 'pro';

  const upgradeWaUrl = buildWhatsAppUrl(
    data?.salesWhatsappNumber || '6281200000000',
    `Halo Tim BizzLab, saya ingin aktivasi *BizzLab Tenant Pro Plan (Rp 199.000/bulan/akun)*.\n\nEmail Akun: ${user?.email ?? '-'}\nNama: ${user?.name ?? '-'}\nWorkspace: ${active.name}`,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            Paket & Langganan
          </h1>
          <p className="text-sm text-muted">
            Langganan melekat pada <strong>Akun Anda</strong> — 1 akun Pro
            otomatis membuka seluruh fitur Pro untuk semua workspace & properti
            yang Anda miliki.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/account">
            <Button variant="secondary">
              <Palette size={15} /> Atur Tema Tampilan
            </Button>
          </Link>
          {!isPro && (
            <a href={upgradeWaUrl} target="_blank" rel="noopener noreferrer">
              <Button>
                <Crown size={15} /> Upgrade ke Pro (Rp 199.000/bln)
              </Button>
            </a>
          )}
        </div>
      </div>

      {/* Active Plan Banner */}
      <Card
        className={
          isPro
            ? 'border-primary/40 bg-primary-soft/30'
            : 'border-border bg-surface'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <StatusBadge tone={isPro ? 'primary' : 'neutral'}>
                {isPro ? 'PRO PLAN AKTIF' : 'FREE (PERMANENT)'}
              </StatusBadge>
              {data && !data.workspaceOwner.isCurrentUserOwner && (
                <StatusBadge tone={wsIsPro ? 'success' : 'neutral'}>
                  Workspace Owner: {wsIsPro ? 'PRO' : 'FREE'}
                </StatusBadge>
              )}
            </div>
            <h2 className="font-display text-xl font-bold text-text">
              {isPro
                ? 'Akun Anda aktif di BizzLab Tenant Pro Plan'
                : 'Anda menggunakan BizzLab Tenant Free (Permanent)'}
            </h2>
            <p className="text-xs text-muted">
              {isPro
                ? data?.account.planExpiresAt
                  ? `Masa aktif Pro hingga ${formatDate(data.account.planExpiresAt)}. Seluruh fitur Pro, Dark Mode, dan Pro Studio aktif.`
                  : 'Masa aktif Pro tanpa batas waktu.'
                : 'Gratis selamanya hingga 10 kamar & 1 properti. Upgrade kapan saja tanpa kehilangan data.'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted">Harga Langganan</p>
            <p className="font-display text-2xl font-bold text-primary">
              {isPro ? formatIdr(199000) : 'Rp 0'}
              <span className="text-xs font-normal text-muted">
                {isPro ? ' / bulan / akun' : ' selamanya'}
              </span>
            </p>
          </div>
        </div>

        {/* Live Usage Meters */}
        {data && (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <UsageBar
              label="Workspace Dimiliki"
              current={data.usage.ownedWorkspaces}
              limit={data.workspaceOwner.limits.maxOwnedWorkspaces}
            />
            <UsageBar
              label="Properti di Workspace Ini"
              current={data.usage.properties}
              limit={data.workspaceOwner.limits.maxPropertiesPerWorkspace}
            />
            <UsageBar
              label="Kamar Aktif"
              current={data.usage.activeRooms}
              limit={data.workspaceOwner.limits.maxActiveRoomsPerWorkspace}
            />
            <UsageBar
              label="Anggota Tim"
              current={data.usage.members}
              limit={data.workspaceOwner.limits.maxMembersPerWorkspace}
            />
          </div>
        )}
      </Card>

      {/* 2 Plan Cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                Free (Permanent)
              </h3>
              {!isPro && <StatusBadge tone="neutral">Paket Saat Ini</StatusBadge>}
            </div>
            <p className="mt-1 text-xs text-muted">
              Cocok untuk pemilik kos pemula yang ingin lepas dari Excel dengan
              pencatatan rapi & bebas biaya.
            </p>
            <p className="mt-4 font-display text-3xl font-bold">
              Rp 0{' '}
              <span className="text-xs font-normal text-muted">
                / selamanya
              </span>
            </p>
            <ul className="mt-4 space-y-2 text-xs text-body">
              <li className="flex items-center gap-2">
                <Check size={14} className="text-success" /> 1 Workspace, 1
                Properti, maks. <strong>10 Kamar Aktif</strong>
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-success" /> Transaksi Sewa,
                Client Ledger & Auto-FIFO Unlimited
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-success" /> Tema{' '}
                <strong>Default Light</strong> & Export CSV
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-success" /> Invoice & Kwitansi
                PDF + Kirim WA
              </li>
            </ul>
          </div>
        </Card>

        <Card className="flex flex-col justify-between border-primary/50 bg-primary-soft/20">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-primary">
                <Sparkles size={18} /> Pro Plan
              </h3>
              <StatusBadge tone="primary">
                {isPro ? 'Aktif' : 'Rekomendasi'}
              </StatusBadge>
            </div>
            <p className="mt-1 text-xs text-muted">
              Untuk bisnis kos berkembang, multi-cabang, kolaborasi staf, dan
              keamanan data kelas enterprise.
            </p>
            <p className="mt-4 font-display text-3xl font-bold text-primary">
              Rp 199.000{' '}
              <span className="text-xs font-normal text-muted">
                / bulan / akun
              </span>
            </p>
            <ul className="mt-4 space-y-2 text-xs text-body">
              <li className="flex items-center gap-2">
                <Check size={14} className="text-primary" />{' '}
                <strong>Unlimited Properti, Kamar & Anggota Tim (RBAC)</strong>
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-primary" /> 4 Tema Eksklusif:{' '}
                <strong>Dark Mode, Executive Midnight, Obsidian Gold & Aurora Studio</strong>
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-primary" /> Import & Export
                Excel (<code>.xlsx</code>), Upload Bukti Transfer & PII Vault
                AES-256-GCM
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-primary" /> Laporan P&L,
                Okupansi, Stok Katalog, Auto-Renew & PDF Tanpa Watermark
              </li>
            </ul>
          </div>

          <div className="mt-5">
            <a
              href={upgradeWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block"
            >
              <Button className="w-full">
                <MessageCircle size={15} />{' '}
                {isPro
                  ? 'Perpanjang Pro via WhatsApp Sales'
                  : 'Aktivasi Pro Plan via WhatsApp Sales'}
              </Button>
            </a>
          </div>
        </Card>
      </div>

      {/* Theme Gallery with Live 15s Try-On */}
      <Card>
        <ThemeSelector compactHeader />
      </Card>

      {/* Detailed Comparison Table */}
      <Card className="overflow-x-auto p-0 sm:p-0">
        <div className="border-b border-border px-5 py-4">
          <h2 className="font-display text-base font-semibold">
            Perbandingan Lengkap Fitur Free vs Pro Plan
          </h2>
          <p className="text-xs text-muted">
            Prinsip Anti-Lockout: jika masa aktif Pro berakhir, data Anda tidak
            pernah dihapus — tetap dapat diakses, ditagih, dan diekspor.
          </p>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-surface-alt/50 text-xs text-muted uppercase">
            <tr>
              <th className="px-5 py-3">Fitur</th>
              <th className="px-4 py-3 text-center">Free (Permanent)</th>
              <th className="px-5 py-3 text-center text-primary">
                Pro (Rp 199.000/bln)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-xs">
            {COMPARISON_ROWS.map((row) => (
              <tr key={row.feature} className="hover:bg-surface-alt/30">
                <td className="px-5 py-3 font-medium text-text">
                  {row.feature}
                </td>
                <td className="px-4 py-3 text-center text-muted">
                  {typeof row.free === 'boolean' ? (
                    row.free ? (
                      <Check size={15} className="mx-auto text-success" />
                    ) : (
                      <XIcon size={15} className="mx-auto text-muted/50" />
                    )
                  ) : (
                    row.free
                  )}
                </td>
                <td className="px-5 py-3 text-center font-medium text-text">
                  {typeof row.pro === 'boolean' ? (
                    row.pro ? (
                      <Check size={15} className="mx-auto text-primary" />
                    ) : (
                      <XIcon size={15} className="mx-auto text-muted/50" />
                    )
                  ) : (
                    <span className="text-primary">{row.pro}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
