import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Crown, Eye, Lock, Sparkles } from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/Button';
import { pushToast } from '@/components/ui/toast-store';
import { currentUserQuery, updateThemeApi } from '@/features/auth/api';
import { ApiError } from '@/lib/api/errors';
import {
  applyDocumentTheme,
  normalizeTheme,
  THEME_OPTIONS,
  type ThemeOption,
  type UserTheme,
} from '@/lib/theme';
import {
  startThemePreview,
  stopThemePreview,
  useThemePreview,
} from '@/lib/theme-preview';

function ThemeMiniPreview({ opt }: { opt: ThemeOption }) {
  const p = opt.preview;
  const isExecutive = opt.id === 'executive';
  const isGold = opt.id === 'obsidian_gold';
  const isAurora = opt.id === 'aurora';

  return (
    <div
      className="relative h-28 w-full overflow-hidden rounded-lg border"
      style={{
        backgroundColor: p.canvas,
        borderColor: p.border,
        backgroundImage: isAurora
          ? 'radial-gradient(circle at 20% 0%, rgba(99,68,245,0.28), transparent 55%), radial-gradient(circle at 88% 15%, rgba(14,147,132,0.24), transparent 55%)'
          : isExecutive
            ? 'radial-gradient(circle at 28% 0%, rgba(79,62,232,0.2), transparent 55%)'
            : isGold
              ? 'radial-gradient(circle at 25% 0%, rgba(229,184,91,0.2), transparent 55%)'
              : undefined,
      }}
    >
      <div className="flex h-full w-full">
        {/* Mini Sidebar */}
        <div
          className="flex w-1/4 flex-col gap-1.5 border-r p-2"
          style={{
            backgroundColor: p.sidebar,
            borderColor: p.border,
          }}
        >
          <div className="flex items-center gap-1">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: p.primary }}
            />
            <span
              className="h-1.5 w-9 rounded-full opacity-80"
              style={{ backgroundColor: isExecutive || isGold ? '#ffffff' : p.text }}
            />
          </div>
          <div className="mt-1 space-y-1">
            <div
              className="h-2.5 w-full rounded"
              style={{
                background:
                  isExecutive || isAurora
                    ? `linear-gradient(90deg, ${p.primary}, ${p.accent})`
                    : p.primary,
                opacity: isGold ? 0.88 : 1,
              }}
            />
            <div
              className="h-2 w-4/5 rounded opacity-35"
              style={{ backgroundColor: p.sidebarText }}
            />
            <div
              className="h-2 w-3/4 rounded opacity-30"
              style={{ backgroundColor: p.sidebarText }}
            />
            <div
              className="h-2 w-4/5 rounded opacity-25"
              style={{ backgroundColor: p.sidebarText }}
            />
          </div>
        </div>

        {/* Mini Main Area */}
        <div className="flex flex-1 flex-col">
          {/* Mini Topbar */}
          <div
            className="flex h-6 items-center justify-between border-b px-2"
            style={{
              backgroundColor: p.topbar,
              borderColor: p.border,
            }}
          >
            <span
              className="h-1.5 w-14 rounded-full opacity-40"
              style={{ backgroundColor: p.text }}
            />
            <span
              className="h-3 w-8 rounded-full"
              style={{
                background:
                  isExecutive || isAurora
                    ? `linear-gradient(90deg, ${p.primary}, ${p.accent})`
                    : p.primary,
              }}
            />
          </div>

          {/* Mini KPI Row + Content Card */}
          <div className="flex flex-1 flex-col gap-1.5 p-2">
            <div className="grid grid-cols-3 gap-1.5">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="relative overflow-hidden rounded border p-1.5"
                  style={{
                    backgroundColor: p.card,
                    borderColor: p.border,
                  }}
                >
                  {(isExecutive || isGold) && (
                    <span
                      className="absolute inset-x-0 top-0 h-0.5"
                      style={{
                        background:
                          idx === 0
                            ? p.primary
                            : idx === 1
                              ? p.accent
                              : '#10b981',
                      }}
                    />
                  )}
                  <div
                    className="h-1 w-6 rounded-full opacity-35"
                    style={{ backgroundColor: p.text }}
                  />
                  <div
                    className="mt-1 h-2 w-9 rounded-full"
                    style={{
                      backgroundColor: idx === 0 ? p.primary : p.text,
                      opacity: idx === 0 ? 0.9 : 0.7,
                    }}
                  />
                </div>
              ))}
            </div>

            <div
              className="flex flex-1 items-end gap-1 rounded border p-1.5"
              style={{
                backgroundColor: p.card,
                borderColor: p.border,
              }}
            >
              {[38, 62, 48, 84, 70, 92, 65].map((h, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-t"
                  style={{
                    height: `${h}%`,
                    background:
                      idx % 2 === 0
                        ? p.primary
                        : isAurora || isExecutive
                          ? p.accent
                          : p.border,
                    opacity: idx % 2 === 0 ? 0.85 : 0.65,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThemeSelector({ compactHeader = false }: { compactHeader?: boolean }) {
  const qc = useQueryClient();
  const { data: user } = useQuery(currentUserQuery);
  const preview = useThemePreview();

  const savedTheme = normalizeTheme(user?.theme);
  const isPro = user?.plan === 'pro';

  const themeMut = useMutation({
    mutationFn: (theme: UserTheme) => updateThemeApi(theme),
    onSuccess: (res) => {
      stopThemePreview();
      const next = normalizeTheme(res.user.theme);
      qc.setQueryData(currentUserQuery.queryKey, res.user);
      applyDocumentTheme(next);
      pushToast(`Tema "${THEME_OPTIONS.find((t) => t.id === next)?.name ?? next}" diterapkan`);
    },
    onError: (err) =>
      pushToast(
        err instanceof ApiError ? err.message : 'Gagal mengganti tema',
        'error',
      ),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-semibold">
            <Sparkles size={17} className="text-primary" />
            Galeri Tema Tampilan BizzLab (5 Tema)
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {isPro
              ? 'Akun Pro aktif — pilih dan ganti semua tema eksklusif kapan saja.'
              : 'Gratis pakai Default Light, atau klik "Intip 15 Detik" untuk mencoba langsung tema Pro di data Anda!'}
          </p>
        </div>
        {!isPro && !compactHeader && (
          <Link to="/billing">
            <Button size="sm">
              <Crown size={14} /> Buka Semua Tema Pro
            </Button>
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {THEME_OPTIONS.map((opt) => {
          const isSavedActive = savedTheme === opt.id && preview.theme === null;
          const isPreviewingThis = preview.theme === opt.id;
          const locked = opt.proOnly && !isPro;

          return (
            <div
              key={opt.id}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition-all ${
                isSavedActive || isPreviewingThis
                  ? 'border-primary bg-primary-soft/45 ring-1 ring-primary/30'
                  : 'border-border bg-surface hover:border-border-strong'
              }`}
            >
              <div className="space-y-3">
                <ThemeMiniPreview opt={opt} />

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-text">
                      {opt.name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        opt.proOnly
                          ? 'border-primary/35 bg-primary-soft text-primary'
                          : 'border-border bg-canvas text-muted'
                      }`}
                    >
                      {locked && <Lock size={10} />}
                      {opt.badge}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-primary/90">
                    {opt.tagline}
                  </p>
                  <p className="mt-1 text-xs text-muted">{opt.description}</p>
                </div>
              </div>

              <div className="mt-3.5 flex items-center gap-2 pt-1">
                {!locked ? (
                  <Button
                    size="sm"
                    variant={isSavedActive ? 'secondary' : 'primary'}
                    className="w-full"
                    disabled={isSavedActive || themeMut.isPending}
                    isLoading={themeMut.isPending && themeMut.variables === opt.id}
                    onClick={() => themeMut.mutate(opt.id)}
                  >
                    {isSavedActive ? (
                      <>
                        <Check size={14} /> Sedang Dipakai
                      </>
                    ) : (
                      'Terapkan Tema'
                    )}
                  </Button>
                ) : isPreviewingThis ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    onClick={() => stopThemePreview()}
                  >
                    Hentikan Preview ({preview.secondsLeft} dtk)
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="flex-1"
                      onClick={() => startThemePreview(opt.id, 15)}
                    >
                      <Eye size={13} /> Intip 15 Detik
                    </Button>
                    <Link to="/billing">
                      <Button size="sm" title="Upgrade ke Pro">
                        <Crown size={13} />
                      </Button>
                    </Link>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
