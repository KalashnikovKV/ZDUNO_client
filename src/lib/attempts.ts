/**
 * Attempts this browser has started, so a reload or a closed tab can continue the same sheet.
 * The token is the only proof of ownership; it never leaves this device except in the
 * X-Attempt-Token header to our own API.
 *
 * Phones and kiosks are shared, so a token is kept for a day, not forever: long enough to
 * reload, come back to the result or retake the quiz the same day, short enough that the next
 * person to pick up the device does not find yesterday's sheets. A handed-in sheet is kept two
 * hours after this device saw it finished: enough to look at the result again, not all day.
 */
export interface SavedAttempt {
  attemptId: string;
  token: string;
  code: string;
  name: string;
  savedAt: number;
  /** When this device first saw the sheet finished; missing while it is open. */
  finishedAt?: number;
}

const KEY = 'zduno.attempts';
const KEEP = 20;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const FINISHED_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/**
 * Attempts saved in this tab that localStorage refused (private mode, a full quota). They
 * still work until the tab closes.
 */
const unsaved = new Map<string, SavedAttempt>();

/** What storage may hold: savedAt is missing in entries from before it existed. */
type StoredAttempt = Omit<SavedAttempt, 'savedAt' | 'finishedAt'> & {
  savedAt?: unknown;
  finishedAt?: unknown;
};

const isStored = (item: unknown): item is StoredAttempt =>
  typeof item === 'object' &&
  item !== null &&
  typeof (item as StoredAttempt).attemptId === 'string' &&
  typeof (item as StoredAttempt).token === 'string';

const fresh = (item: SavedAttempt, now: number) =>
  now - item.savedAt <= MAX_AGE_MS &&
  (item.finishedAt === undefined || now - item.finishedAt <= FINISHED_MAX_AGE_MS);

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
    const { savedAt, finishedAt, ...rest } = item;
    const usable = typeof savedAt === 'number' && Number.isFinite(savedAt) && savedAt <= now;
    const entry: SavedAttempt = { ...rest, savedAt: usable ? savedAt : now };
    if (!usable) changed = true;
    // A finish stamp from the future or of the wrong type counts as "finished now".
    if (finishedAt !== undefined) {
      const finishUsable = typeof finishedAt === 'number' && Number.isFinite(finishedAt) && finishedAt <= now;
      entry.finishedAt = finishUsable ? finishedAt : now;
      if (!finishUsable) changed = true;
    }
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

/**
 * Saves a new sheet. One open sheet per code is kept: a new one replaces the open one this device
 * had for the same code (the organizer still sees both); finished ones stay for their result.
 */
export function saveAttempt(item: Omit<SavedAttempt, 'savedAt' | 'finishedAt'>) {
  const entry: SavedAttempt = { ...item, savedAt: Date.now() };
  const replaced = (x: SavedAttempt) =>
    x.attemptId === item.attemptId || (x.code === item.code && x.finishedAt === undefined);
  for (const [attemptId, x] of unsaved) if (replaced(x)) unsaved.delete(attemptId);
  const stored = writeStored([entry, ...readStored().filter((x) => !replaced(x))]);
  if (!stored) unsaved.set(item.attemptId, entry);
}

/** The sheet is handed in: from now on it is kept two hours, not a day. */
export function markFinished(attemptId: string) {
  const now = Date.now();
  const pending = unsaved.get(attemptId);
  if (pending && pending.finishedAt === undefined) unsaved.set(attemptId, { ...pending, finishedAt: now });
  const stored = readStored();
  if (!stored.some((x) => x.attemptId === attemptId && x.finishedAt === undefined)) return;
  writeStored(stored.map((x) => (x.attemptId === attemptId ? { ...x, finishedAt: now } : x)));
}

export const hasSavedAttempts = () => readAll().length > 0;

/** A shared device: remove every sheet this browser keeps. */
export function forgetAllAttempts() {
  unsaved.clear();
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Storage refused: nothing was kept there.
  }
}

export const findAttempt = (attemptId: string) => readAll().find((x) => x.attemptId === attemptId);

export const latestAttemptFor = (code: string) => readAll().find((x) => x.code === code);

export function forgetAttempt(attemptId: string) {
  unsaved.delete(attemptId);
  writeStored(readStored().filter((x) => x.attemptId !== attemptId));
}
