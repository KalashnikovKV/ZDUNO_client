interface LogoProps {
  className?: string;
}

/** The wordmark: the last letter is a filled answer bubble. */
export function Logo({ className = '' }: LogoProps) {
  return (
    <span
      role="img"
      aria-label="ZDUNO"
      className={`inline-flex items-center font-bold leading-none tracking-[-0.02em] [font-stretch:75%] ${className}`}
    >
      <span aria-hidden="true">ZDUN</span>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="ml-[0.05em] h-[0.74em] w-[0.74em]">
        <circle cx="12" cy="12" r="10.8" fill="none" stroke="var(--color-form)" strokeWidth="2" />
        <path
          d="M12.4 4.3c4.3.2 7.4 3.4 7.3 7.8-.1 4.3-3.6 7.6-7.9 7.6-4.4 0-7.6-3.5-7.5-7.9.1-4.4 3.6-7.7 8.1-7.5Z"
          fill="var(--color-graphite)"
        />
      </svg>
    </span>
  );
}
