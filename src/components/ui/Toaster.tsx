import { X } from 'lucide-react';

import { dismissToast, useToasts } from '@/components/ui/toast-store';

export function Toaster() {
  const toasts = useToasts();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2 print:hidden"
    >
      {toasts.map((t) => {
        const cls =
          t.tone === 'error'
            ? 'border-danger-border bg-danger-soft text-danger'
            : t.tone === 'info'
              ? 'border-info-border bg-info-soft text-info'
              : 'border-success-border bg-success-soft text-success';
        return (
          <div
            key={t.id}
            className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm font-medium shadow-md ${cls}`}
          >
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => dismissToast(t.id)}
              className="opacity-70 hover:opacity-100"
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
