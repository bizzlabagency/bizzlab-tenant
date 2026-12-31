export type SemanticTone =
  | 'info'
  | 'primary'
  | 'violet'
  | 'warning'
  | 'teal'
  | 'success'
  | 'danger'
  | 'neutral';

export const TONE_CLASSES: Record<
  SemanticTone,
  { bar: string; dot: string; pill: string }
> = {
  info: {
    bar: 'bg-info',
    dot: 'bg-info',
    pill: 'border-info-border bg-info-soft text-info',
  },
  primary: {
    bar: 'bg-primary',
    dot: 'bg-primary',
    pill: 'border-primary/25 bg-primary-soft text-primary',
  },
  violet: {
    bar: 'bg-violet',
    dot: 'bg-violet',
    pill: 'border-violet-border bg-violet-soft text-violet',
  },
  warning: {
    bar: 'bg-warning',
    dot: 'bg-warning',
    pill: 'border-warning-border bg-warning-soft text-warning',
  },
  teal: {
    bar: 'bg-teal',
    dot: 'bg-teal',
    pill: 'border-teal-border bg-teal-soft text-teal',
  },
  success: {
    bar: 'bg-success',
    dot: 'bg-success',
    pill: 'border-success-border bg-success-soft text-success',
  },
  danger: {
    bar: 'bg-danger',
    dot: 'bg-danger',
    pill: 'border-danger-border bg-danger-soft text-danger',
  },
  neutral: {
    bar: 'bg-muted/60',
    dot: 'bg-muted/60',
    pill: 'border-border bg-surface-alt text-muted',
  },
};

export function roomStatusTone(status: string): SemanticTone {
  switch (status) {
    case 'AVAILABLE':
      return 'success';
    case 'OCCUPIED':
      return 'primary';
    case 'RESERVED':
      return 'info';
    case 'CLEANING':
      return 'warning';
    case 'MAINTENANCE':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function paymentStatusTone(status: string): SemanticTone {
  switch (status) {
    case 'PAID':
    case 'SETTLED':
      return 'success';
    case 'CREDIT_BALANCE':
    case 'OVERPAID':
      return 'teal';
    case 'PARTIAL':
      return 'warning';
    case 'UNPAID':
    case 'OUTSTANDING':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function bookingStatusTone(status: string): SemanticTone {
  switch (status) {
    case 'CHECKED_IN':
      return 'primary';
    case 'RESERVED':
      return 'info';
    case 'CHECKED_OUT':
      return 'success';
    case 'CANCELLED':
    case 'NO_SHOW':
      return 'neutral';
    default:
      return 'neutral';
  }
}
