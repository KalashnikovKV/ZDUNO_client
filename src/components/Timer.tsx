import { clock, spoken } from '../lib/time';

/** The time left; a red pill in the last 30 seconds. */
export function Timer({ secondsLeft }: { secondsLeft: number }) {
  const urgent = secondsLeft <= 30;
  return (
    <div className="timer flex-none" data-urgent={urgent || undefined}>
      <span
        role="timer"
        aria-label={`Time left: ${spoken(secondsLeft)}`}
        className="tabular text-2xl leading-none font-semibold"
      >
        {clock(secondsLeft)}
      </span>
      <span className="sr-only" aria-live="assertive">
        {secondsLeft > 0 && urgent ? 'Less than 30 seconds left.' : ''}
      </span>
    </div>
  );
}
