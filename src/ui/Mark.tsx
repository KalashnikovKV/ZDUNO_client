export type MarkKind = 'tick' | 'cross' | 'blank';

interface MarkProps {
  kind: MarkKind;
  /** Spoken name of the mark; without it the mark is decorative and hidden from screen readers. */
  label?: string;
  /** Drawn in the colour of the text around it, for a mark on a filled bubble. */
  plain?: boolean;
  className?: string;
}

const PATHS: Record<MarkKind, string> = {
  tick: 'M5 15l6 6L23 8',
  cross: 'M7 7l14 14M21 7L7 21',
  blank: 'M6 14h16',
};

const COLOURS: Record<MarkKind, string> = {
  tick: 'text-correct',
  cross: 'text-wrong',
  blank: 'text-ink-soft',
};

/** The server's mark: a green tick, a red cross, or a dash for a question left blank. */
export function Mark({ kind, label, plain, className = 'h-6 w-6' }: MarkProps) {
  return (
    <svg
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      viewBox="0 0 28 28"
      className={`flex-none ${plain ? '' : COLOURS[kind]} ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[kind]} />
    </svg>
  );
}
