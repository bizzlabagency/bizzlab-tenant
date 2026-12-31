import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  dismissible?: boolean;
  wide?: boolean;
  children: ReactNode;
}

export function Modal({
  open,
  title,
  onClose,
  dismissible = true,
  wide = false,
  children,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        if (!dismissible) event.preventDefault();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-xl border border-border bg-surface p-6 text-text shadow-xl backdrop:bg-midnight/45`}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} className="font-display text-lg font-semibold">
          {title}
        </h2>
        {dismissible && (
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="rounded-lg p-1 text-muted hover:bg-surface-alt hover:text-text"
          >
            <X size={18} />
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}
