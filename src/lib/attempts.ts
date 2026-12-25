/**
 * Attempts this browser has started, so a reload or a closed tab can continue the same sheet.
 * The token is the only proof of ownership; it never leaves this device except in the
 * X-Attempt-Token header to our own API.
 *
 * Phones and kiosks are shared, so a token is kept for a day, not forever: long enough to
 * reload, come back to the result or retake the quiz the same day, short enough that the next
 * person to pick up the device does not find yesterday's sheets.
 */
export interface SavedAttempt {
  attemptId: string;
  token: string;
  code: string;
  name: string;
  savedAt: number;
}

const KEY = 'zduno.attempts';
const KEEP = 20;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Attempts saved in this tab that localStorage refused (private mode, a full quota). They
 * still work until the tab closes.
 */
const unsaved = new Map<string, SavedAttempt>();

/** What storage may hold: savedAt is missing in entries from before it existed. */
type StoredAttempt = Omit<SavedAttempt, 'savedAt'> & { savedAt?: unknown };

const isStored = (item: unknown): item is StoredAttempt =>
  typeof item === 'object' &&
  item !== null &&
  typeof (item as StoredAttempt).attemptId === 'string' &&
  typeof (item as StoredAttempt).token === 'string';

const fresh = (item: SavedAttempt, now: number) => now - item.savedAt <= MAX_AGE_MS;

/**
 * Stored attempts younger than a day; older ones are removed from storage as they are found.
 * An entry without a usable savedAt (written before it existed, or with a clock that ran ahead)
 * is stamped now rather than dropped: it may be a sheet someone is filling in right now, and
 * from here on it expires like any other.
 */
function readStored(): SavedAttempt[] {
  let parsed: unknown;
  try {
    const raw = window.localStorage.getItem(KEY);
    parsed = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const now = Date.now();
  let changed = false;
  const kept: SavedAttempt[] = [];
  for (const item of parsed) {
    if (!isStored(item)) {
      changed = true;
      continue;
    }
    const { savedAt } = item;
    const usable = typeof savedAt === 'number' && Number.isFinite(savedAt) && savedAt <= now;
    const entry: SavedAttempt = { ...item, savedAt: usable ? savedAt : now };
    if (!usable) changed = true;
    if (fresh(entry, now)) kept.push(entry);
    else changed = true;
  }
  if (changed) writeStored(kept);
  return kept;
}

/** Newest first. */
function readAll(): SavedAttempt[] {
  const now = Date.now();
  for (const [attemptId, item] of unsaved) if (!fresh(item, now)) unsaved.delete(attemptId);
  const stored = readStored();
  const extra = [...unsaved.values()].filter((item) => !stored.some((x) => x.attemptId === item.attemptId));
  return [...extra, ...stored].sort((a, b) => b.savedAt - a.savedAt);
}

function writeStored(items: SavedAttempt[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items.slice(0, KEEP)));
    return true;
  } catch {
    return false;
  }
}

export function saveAttempt(item: Omit<SavedAttempt, 'savedAt'>) {
  const entry = { ...item, savedAt: Date.now() };
  const stored = writeStored([entry, ...readStored().filter((x) => x.attemptId !== item.attemptId)]);
  if (stored) unsaved.delete(item.attemptId);
  else unsaved.set(item.attemptId, entry);
}

export const findAttempt = (attemptId: string) => readAll().find((x) => x.attemptId === attemptId);

export const latestAttemptFor = (code: string) => readAll().find((x) => x.code === code);

export function forgetAttempt(attemptId: string) {
  unsaved.delete(attemptId);
  writeStored(readStored().filter((x) => x.attemptId !== attemptId));
}
