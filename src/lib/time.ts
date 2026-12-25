import { useEffect, useState } from 'react';

/** 65 → "1:05" */
export function clock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/** 65 → "1 min 5 s", 40 → "40 s", 120 → "2 min" */
export function spoken(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  if (!minutes) return `${rest} s`;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/** The server's deadline and clock, and when this device received them. */
export interface ServerClock {
  deadlineAt: string;
  serverTime: string;
  /** Date.now() when the response arrived. */
  receivedAt: number;
}

/**
 * Seconds until the server's deadline. The difference between the server clock and this
 * device's clock is taken at the moment the response arrived, so neither a wrong phone clock
 * nor a response kept in the cache for a while changes the time left.
 */
export function useSecondsLeft(clock: ServerClock | undefined, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [running]);
  if (!clock) return 0;
  const skew = Date.parse(clock.serverTime) - clock.receivedAt;
  // `now` may predate a response that arrived after mounting; it is at least its arrival.
  const current = Math.max(now, clock.receivedAt);
  return Math.max(0, Math.ceil((Date.parse(clock.deadlineAt) - current - skew) / 1000));
}

/**
 * The time left as a tab title shows it: whole minutes (rounded up) while more than a minute
 * remains, then steps of 10 s. The text changes at most once a minute, then every 10 s, so the
 * tab title does not flicker with the 250 ms dial.
 */
export function tabTimeLeft(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  if (safe > 60) return `${Math.ceil(safe / 60)} min`;
  return `${Math.ceil(safe / 10) * 10} s`;
}
