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

/** A printed label above an input, with an optional hint and an error in red pen colour. */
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
      <label htmlFor={id} className="label mb-1.5">
        {label}
      </label>
      {control}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-pen">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-graphite-soft">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
