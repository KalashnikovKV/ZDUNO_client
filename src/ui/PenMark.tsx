interface PenMarkProps {
  kind: 'tick' | 'cross';
  /** Spoken name of the mark; without it the mark is decorative and hidden from screen readers. */
  label?: string;
  className?: string;
}

/** A grader's mark in red pen. The strokes draw themselves unless motion is reduced. */
export function PenMark({ kind, label, className = '' }: PenMarkProps) {
  return (
    <svg
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      viewBox="0 0 32 32"
      className={`text-pen ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'tick' ? (
        <path
          className="pen-stroke"
          pathLength={1}
          d="M4.5 17.8c2.8 1.6 5.2 4.1 7.4 7.4 3.9-9 9.1-15.9 15.8-20.8"
        />
      ) : (
        <>
          <path className="pen-stroke" pathLength={1} d="M7 6.8c6.3 5.6 12 11.6 17.8 18.6" />
          <path className="pen-stroke" pathLength={1} d="M25.4 6.2C18.9 11.9 13.2 18.4 7.2 26" />
        </>
      )}
    </svg>
  );
}

/** A loose hand-drawn loop around a grade. */
export function PenRing({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 84"
      preserveAspectRatio="none"
      className={`text-pen ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
    >
      <path
        className="pen-stroke"
        pathLength={1}
        d="M66 9C94 8 115 22 113 42c-2 21-27 35-56 34C27 75 6 61 7 41 8 22 30 8 58 7c14 0 25 2 33 6"
      />
    </svg>
  );
}
