interface LogoProps {
  className?: string;
}

/** The wordmark: the last letter is a filled answer bubble. */
export function Logo({ className = '' }: LogoProps) {
  return (
    <span
      role="img"
      aria-label="ZDUNO"
      className={`inline-flex items-center leading-none font-bold ${className}`}
    >
      <span aria-hidden="true">ZDUN</span>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="ml-[0.1em] h-[0.84em] w-[0.84em]">
        <circle cx="12" cy="12" r="12" fill="var(--logo-dot, var(--color-mark))" />
      </svg>
    </span>
  );
}
