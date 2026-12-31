import { useId, type ComponentProps } from 'react';

type SelectFieldProps = Omit<ComponentProps<'select'>, 'id'> & {
  label: string;
  error?: string;
  hint?: string;
};

export function SelectField({
  label,
  error,
  hint,
  className = '',
  children,
  ...props
}: SelectFieldProps) {
  const id = useId();
  const message = error ?? hint;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text">
        {label}
      </label>
      <select
        {...props}
        id={id}
        aria-invalid={Boolean(error)}
        className={`h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text focus:border-primary focus:outline-2 focus:outline-primary-soft aria-invalid:border-danger ${className}`}
      >
        {children}
      </select>
      {message && (
        <p className={`mt-1 text-xs ${error ? 'text-danger' : 'text-muted'}`}>
          {message}
        </p>
      )}
    </div>
  );
}
