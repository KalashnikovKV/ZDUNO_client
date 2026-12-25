import { wedge } from '../lib/dial';
import { clock, spoken } from '../lib/time';

interface TimerProps {
  secondsLeft: number;
  totalSeconds: number;
  className?: string;
}

/** A stopwatch dial with the remaining time; it turns red-pen in the last 30 seconds. */
export function Timer({ secondsLeft, totalSeconds, className = '' }: TimerProps) {
  const urgent = secondsLeft <= 30;
  return (
    <div className={`flex items-center gap-2 ${urgent ? 'text-pen' : 'text-graphite'} ${className}`}>
      <svg viewBox="0 0 40 40" className="h-10 w-10 flex-none" aria-hidden="true">
        <circle
          cx="20"
          cy="20"
          r="18.2"
          fill="var(--color-sheet)"
          stroke="var(--color-form)"
          strokeWidth="1.6"
        />
        {Array.from({ length: 12 }, (_, i) => (
          <line
            key={i}
            x1="20"
            y1="3.4"
            x2="20"
            y2={i % 3 === 0 ? 6.6 : 5.2}
            stroke="var(--color-form)"
            strokeWidth="1.4"
            transform={`rotate(${i * 30} 20 20)`}
          />
        ))}
        <path d={wedge(totalSeconds > 0 ? secondsLeft / totalSeconds : 0)} fill="currentColor" />
      </svg>
      <span
        role="timer"
        aria-label={`Time left: ${spoken(secondsLeft)}`}
        className="condensed tabular text-[1.75rem] font-semibold leading-none"
      >
        {clock(secondsLeft)}
      </span>
      <span className="sr-only" aria-live="assertive">
        {secondsLeft > 0 && urgent ? 'Less than 30 seconds left.' : ''}
      </span>
    </div>
  );
}
