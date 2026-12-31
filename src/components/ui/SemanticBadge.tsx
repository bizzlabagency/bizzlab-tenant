import type { ReactNode } from 'react';

import { TONE_CLASSES, type SemanticTone } from '@/lib/semantic-badges';

export function StatusBadge({
  tone,
  children,
  className = '',
}: {
  tone: SemanticTone;
  children: ReactNode;
  className?: string;
}) {
  const classes = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${classes.pill} ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${classes.dot}`}
        aria-hidden
      />
      <span>{children}</span>
    </span>
  );
}

export function CategoryBadge({
  tone,
  children,
  className = '',
}: {
  tone: SemanticTone;
  children: ReactNode;
  className?: string;
}) {
  const classes = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${classes.pill} ${className}`}
    >
      {children}
    </span>
  );
}
