import type { ComponentProps } from 'react';

const variants = {
  primary: 'bizzlab-btn-primary bg-primary text-on-primary hover:bg-primary-hover',
  secondary: 'border border-border bg-surface text-text hover:bg-canvas',
  danger: 'bg-danger text-on-primary hover:opacity-90',
  ghost: 'text-body hover:bg-surface-alt hover:text-text',
};

const sizes = {
  sm: 'h-9 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-5 text-sm',
};

type ButtonProps = ComponentProps<'button'> & {
  isLoading?: boolean;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function Button({
  isLoading = false,
  variant = 'primary',
  size = 'md',
  disabled,
  children,
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || isLoading}
      aria-busy={isLoading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {isLoading ? 'Memproses…' : children}
    </button>
  );
}
