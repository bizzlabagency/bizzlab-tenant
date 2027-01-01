import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Crown, Eye, LogOut, Menu, User as UserIcon, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';

import { Button } from '@/components/ui/Button';
import { currentUserQuery, logoutApi } from '@/features/auth/api';
import { getNotificationsApi } from '@/features/release2/api';
import { useWorkspace } from '@/features/workspace/context';
import { navigationGroups } from '@/layouts/navigation';
import {
  applyDocumentTheme,
  getThemeOption,
  isDarkSidebarTheme,
  normalizeTheme,
} from '@/lib/theme';
import { stopThemePreview, useThemePreview } from '@/lib/theme-preview';

function NavList({
  canViewAudit,
  isSuperAdmin,
  notifBadge,
  onNavigate,
}: {
  canViewAudit: boolean;
  isSuperAdmin: boolean;
  notifBadge: number;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Navigasi utama" className="space-y-5">
      {navigationGroups.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className="bizzlab-nav-group px-3 text-[11px] font-semibold tracking-wider text-muted uppercase">
            {group.title}
          </p>
          {group.items
            .filter(
              (item) =>
                (!item.auditOnly || canViewAudit) &&
                (!item.superAdminOnly || isSuperAdmin),
            )
            .map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `bizzlab-nav-link flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bizzlab-nav-link-active bg-primary-soft text-primary'
                      : 'text-muted hover:bg-canvas hover:text-text'
                  }`
                }
              >
                <Icon size={17} aria-hidden />
                <span className="flex-1">{label}</span>
                {to === '/notifications' && notifBadge > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                    {notifBadge > 99 ? '99+' : notifBadge}
                  </span>
                )}
              </NavLink>
            ))}
        </div>
      ))}
    </nav>
  );
}

function Brand({ isDark }: { isDark: boolean }) {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-2.5 px-3 text-lg font-semibold text-text transition-opacity hover:opacity-85"
    >
      <img
        src={isDark ? '/brand/bizzlab-logo-white.png' : '/brand/bizzlab-logo.png'}
        alt="BizzLab Tenant"
        width={26}
        height={26}
        className="h-6.5 w-6.5 shrink-0 object-contain"
      />
      <span className="bizzlab-brand-title font-display tracking-tight text-primary">
        BizzLab Tenant
      </span>
    </Link>
  );
}

export function AppLayout() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const {
    active,
    workspaces,
    setActiveWorkspaceId,
    properties,
    activePropertyId,
    setActivePropertyId,
    canViewAudit,
  } = useWorkspace();
  const { data: user } = useQuery(currentUserQuery);
  const notifQ = useQuery({
    queryKey: ['notifications', active.id, activePropertyId],
    queryFn: () => getNotificationsApi(active.id, activePropertyId),
    refetchInterval: 60_000,
  });
  const notifBadge = notifQ.data?.totalBadge ?? 0;
  const preview = useThemePreview();
  const savedTheme = normalizeTheme(user?.theme);
  const activeTheme = preview.theme ?? savedTheme;
  const isDarkSidebar = isDarkSidebarTheme(activeTheme);

  useEffect(() => {
    applyDocumentTheme(activeTheme, preview.theme === null);
  }, [activeTheme, preview.theme]);

  const logoutMut = useMutation({
    mutationFn: logoutApi,
    onSettled: () => {
      stopThemePreview();
      qc.clear();
      navigate('/login', { replace: true });
    },
  });

  const drawer = useRef<HTMLDialogElement>(null);
  const closeDrawer = () => drawer.current?.close();

  return (
    <div className="min-h-dvh lg:pl-64 print:pl-0">
      <aside className="bizzlab-sidebar fixed inset-y-0 left-0 hidden w-64 overflow-y-auto border-r border-border bg-surface p-4 lg:block print:hidden">
        <div className="mb-6">
          <Brand isDark={isDarkSidebar} />
        </div>
        <NavList
          canViewAudit={canViewAudit}
          isSuperAdmin={Boolean(user?.isSuperAdmin)}
          notifBadge={notifBadge}
        />
      </aside>

      <dialog
        ref={drawer}
        aria-label="Menu"
        className="bizzlab-sidebar m-0 h-dvh max-h-none w-64 space-y-5 border-r border-border bg-surface p-4 text-text backdrop:bg-midnight/40"
      >
        <div className="flex items-center justify-between">
          <Brand isDark={isDarkSidebar} />
          <button type="button" aria-label="Tutup menu" onClick={closeDrawer}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <NavList
          canViewAudit={canViewAudit}
          isSuperAdmin={Boolean(user?.isSuperAdmin)}
          notifBadge={notifBadge}
          onNavigate={closeDrawer}
        />
      </dialog>

      <header className="bizzlab-topbar sticky top-0 z-20 flex h-16 items-center gap-2.5 border-b border-border bg-surface px-4 sm:px-6 print:hidden">
        <button
          type="button"
          aria-label="Buka menu"
          className="rounded-lg p-1.5 text-muted hover:bg-surface-alt lg:hidden"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu size={20} aria-hidden />
        </button>

        {/* Workspace Switcher */}
        <select
          aria-label="Pilih Workspace"
          value={active.id}
          onChange={(e) => setActiveWorkspaceId(e.target.value)}
          className="h-9 max-w-44 rounded-lg border border-border bg-surface px-2.5 text-sm font-medium text-text focus:border-primary focus:outline-none"
        >
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>

        {/* Property Switcher */}
        {properties.length > 0 && (
          <div className="hidden items-center gap-1.5 rounded-lg border border-border bg-surface-alt/60 px-2.5 sm:inline-flex">
            <Building2 size={14} className="text-muted" aria-hidden />
            <select
              aria-label="Filter Properti"
              value={activePropertyId ?? ''}
              onChange={(e) => setActivePropertyId(e.target.value || null)}
              className="h-9 bg-transparent text-xs font-medium text-text focus:outline-none"
            >
              <option value="">Semua Properti ({properties.length})</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>
        )}

        <Link
          to="/billing"
          className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase transition-colors ${
            user?.plan === 'pro'
              ? 'border-primary/35 bg-primary-soft text-primary'
              : 'border-border bg-surface-alt text-muted hover:border-primary/40 hover:text-primary'
          }`}
          title="Lihat Paket & Langganan"
        >
          <Crown size={12} aria-hidden />
          <span>{user?.plan === 'pro' ? 'PRO' : 'FREE'}</span>
        </Link>

        <Link
          to="/account"
          className="inline-flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-text transition-colors hover:bg-canvas"
          title="Pengaturan Akun"
        >
          <UserIcon size={16} className="shrink-0 text-muted" aria-hidden />
          <span className="hidden max-w-40 truncate sm:inline">{user?.name}</span>
          <span className="rounded-full border border-primary/25 bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary uppercase">
            {active.role}
          </span>
        </Link>

        <button
          type="button"
          onClick={() => logoutMut.mutate()}
          disabled={logoutMut.isPending}
          title="Keluar"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium text-muted hover:bg-canvas hover:text-text"
        >
          <LogOut size={14} aria-hidden />
          <span className="hidden sm:inline">Keluar</span>
        </button>
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6 print:max-w-none print:p-0">
        <Outlet />
      </main>

      {preview.theme && (
        <div className="fixed right-4 bottom-4 z-50 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/40 bg-surface/95 px-4 py-3 text-xs shadow-2xl backdrop-blur-md print:hidden">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Eye size={14} />
            </span>
            <div>
              <p className="font-semibold text-text">
                Preview: {getThemeOption(preview.theme).name}
              </p>
              <p className="text-muted">
                Otomatis kembali dalam{' '}
                <strong className="font-mono text-primary">
                  {preview.secondsLeft} dtk
                </strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Link to="/billing" onClick={() => stopThemePreview()}>
              <Button size="sm">
                <Crown size={13} /> Upgrade Pro
              </Button>
            </Link>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => stopThemePreview()}
            >
              Tutup
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
