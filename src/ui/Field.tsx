import { cloneElement, isValidElement, type ReactNode } from 'react';

interface FieldProps {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}

interface DescribedProps {
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** A label above an input, with an optional hint, or what is wrong in its place. */
export function Field({ id, label, hint, error, children, className = '' }: FieldProps) {
  // The control points at its hint or error, so a screen reader reads it on focus.
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const control = isValidElement<DescribedProps>(children)
    ? cloneElement(children, {
        'aria-describedby': children.props['aria-describedby'] ?? describedBy,
        'aria-invalid': children.props['aria-invalid'] ?? (error ? true : undefined),
      })
    : children;
  return (
    <div className={className}>
      <label htmlFor={id} className="label mb-2">
        {label}
      </label>
      {control}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 text-small font-medium text-wrong">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-2 text-small text-ink-soft">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
