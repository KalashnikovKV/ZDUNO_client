/**
 * Saving answers as the person chooses them, in the quizzes that mark later (feedback on_hand_in
 * or after_close): there is no Mark answer button, a choice goes to the server by itself and can
 * be changed or cleared until the sheet is handed in.
 *
 * - One request at a time for the whole sheet: the sheet's budget on the server (PER_SHEET, 120
 *   a minute) is shared by every request, and answers to one sheet are written one after another
 *   there anyway. Requests about one question never overlap.
 * - The last choice wins: a choice made while an earlier one is on its way is sent after it, and
 *   only the latest one (choices in between are skipped).
 * - A choice that matches what the server holds is not sent at all.
 * - 429: everything waits a pause and then goes on by itself; the choices stay on the sheet.
 * - A lost connection or a server error leaves the answer "Not saved" with Try again; the next
 *   choice, Try again or the connection coming back sends it again.
 * - 400 (the server refused the answer itself) is not sent again until the person changes it.
 * - Anything else (time up, sheet handed in, quiz closed, sheet gone) ends saving: the sheet is
 *   re-read and shows what the server says.
 *
 * Nothing here knows whether an answer is right: the server does not say so while marks are hidden.
 */

/** Why a save did not get through, when trying again later may help. */
export type Failure = 'limit' | 'network' | 'server';

/** What one request achieved, as the sheet's `send` reports it. */
export type SaveOutcome =
  | { kind: 'saved' }
  | { kind: 'refused'; message: string }
  | { kind: 'failed'; message: string; failure: Failure }
  | { kind: 'stopped'; message: string };

/** What the question shows under its answer. */
export type SaveStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'refused'; message: string }
  | { kind: 'failed'; message: string; failure: Failure }
  | { kind: 'stopped'; message: string };

/** Why the hand-in could not save everything first (same shapes as marking drafts on hand-in). */
export type SaveTrouble =
  | { kind: 'refused'; questionIds: string[] }
  | { kind: 'stopped'; message: string; waiting: number; failure?: Failure };

/** A typed answer is sent after this pause in typing, or when the line loses focus. */
export const TYPING_PAUSE_MS = 700;
/** After a 429 nothing is sent for this long; then the waiting answers go by themselves. */
export const LIMIT_PAUSE_MS = 15_000;

interface Entry {
  /** What the server holds; empty: no answer. */
  server: string[];
  /** The person's latest choice here; undefined until they change this question. */
  wanted?: string[];
  status: SaveStatus;
  /** A typed answer waits for the pause in typing. */
  timer?: ReturnType<typeof setTimeout>;
}

/** The same choice, whatever order the boxes were ticked in. */
function same(a: readonly string[], b: readonly string[]) {
  if (a.length !== b.length) return false;
  const sorted = [...b].sort();
  return [...a].sort().every((value, index) => value === sorted[index]);
}

export class AnswerSaver {
  private readonly entries = new Map<string, Entry>();
  private readonly queue: string[] = [];
  private loop: Promise<void> | null = null;
  private pausedUntil = 0;
  private pauseMessage = '';
  private resumeTimer?: ReturnType<typeof setTimeout>;
  /** The sheet takes no more answers (handed in, time up, closed, gone). */
  private ended = false;
  /** The question whose request is on its way. */
  private sending?: string;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  /**
   * @param send saves one answer (an empty response clears it) and says how it went.
   */
  constructor(
    private readonly send: (questionId: string, response: string[]) => Promise<SaveOutcome>,
    private readonly limitPauseMs = LIMIT_PAUSE_MS,
  ) {}

  /** For useSyncExternalStore: every change bumps the version. */
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getVersion = () => this.version;

  private notify() {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  /**
   * What the server holds, from the sheet as it was read. A question the person has changed here
   * keeps their choice; the others follow the server.
   */
  sync(questions: readonly { id: string; answer: { response: string[] } | null }[]) {
    let changed = false;
    for (const question of questions) {
      const server = [...(question.answer?.response ?? [])];
      const entry = this.entries.get(question.id);
      if (!entry) {
        this.entries.set(question.id, {
          server,
          status: server.length ? { kind: 'saved' } : { kind: 'idle' },
        });
        changed = true;
      } else if (entry.wanted === undefined && !same(entry.server, server)) {
        entry.server = server;
        entry.status = server.length ? { kind: 'saved' } : { kind: 'idle' };
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  private entry(questionId: string): Entry {
    let entry = this.entries.get(questionId);
    if (!entry) {
      entry = { server: [], status: { kind: 'idle' } };
      this.entries.set(questionId, entry);
    }
    return entry;
  }

  /** The answer as the sheet shows it: the person's latest choice, or what the server holds. */
  chosen(questionId: string): string[] {
    const entry = this.entries.get(questionId);
    return entry?.wanted ?? entry?.server ?? [];
  }

  status(questionId: string): SaveStatus {
    return this.entries.get(questionId)?.status ?? { kind: 'idle' };
  }

  private static unsaved(entry: Entry) {
    return entry.wanted !== undefined && !same(entry.wanted, entry.server);
  }

  /** Answers chosen here that the server does not hold yet. */
  unsavedCount(): number {
    let count = 0;
    for (const entry of this.entries.values()) if (AnswerSaver.unsaved(entry)) count += 1;
    return count;
  }

  private enqueue(questionId: string, first = false) {
    const at = this.queue.indexOf(questionId);
    if (at !== -1) this.queue.splice(at, 1);
    if (first) this.queue.unshift(questionId);
    else this.queue.push(questionId);
  }

  private paused() {
    return Date.now() < this.pausedUntil;
  }

  /** The status of an answer that waits to be sent: saving, or still in the pause after a 429. */
  private waitingStatus(): SaveStatus {
    return this.paused()
      ? { kind: 'failed', message: this.pauseMessage, failure: 'limit' }
      : { kind: 'saving' };
  }

  /**
   * The person chose (an empty response clears the answer). Sent at once, or after `delayMs`
   * without another change (typing).
   */
  choose(questionId: string, response: readonly string[], delayMs = 0) {
    if (this.ended) return;
    const entry = this.entry(questionId);
    entry.wanted = [...response];
    clearTimeout(entry.timer);
    entry.timer = undefined;
    if (!AnswerSaver.unsaved(entry)) {
      // Back to what the server holds: nothing to send. A request of this question on its way is
      // followed by a check of the latest choice, which sends it back if the request changed it.
      if (this.sending !== questionId) {
        entry.status = entry.server.length ? { kind: 'saved' } : { kind: 'idle' };
      }
      this.notify();
      return;
    }
    entry.status = this.waitingStatus();
    if (delayMs > 0) {
      entry.timer = setTimeout(() => {
        entry.timer = undefined;
        this.enqueue(questionId);
        void this.kick();
      }, delayMs);
    } else {
      this.enqueue(questionId);
      void this.kick();
    }
    this.notify();
  }

  /** Sends a typed answer now instead of after the pause (the line lost focus). */
  flush(questionId: string) {
    const entry = this.entries.get(questionId);
    if (!entry?.timer) return;
    clearTimeout(entry.timer);
    entry.timer = undefined;
    this.enqueue(questionId);
    void this.kick();
  }

  /**
   * Try again: every answer that is not saved, now, even during the pause after a 429 (the
   * person asked). Answers the server refused wait for a change.
   */
  retry(): Promise<void> {
    if (this.ended) return Promise.resolve();
    this.endPause();
    this.queueUnsaved();
    this.notify();
    return this.kick();
  }

  /**
   * The hand-in: sends every answer that is not saved yet, one at a time, and says what kept it
   * from saving them all. A typed answer waiting for its pause goes now.
   */
  async saveAll(): Promise<SaveTrouble | null> {
    if (this.ended) return this.trouble();
    this.endPause();
    this.queueUnsaved();
    this.notify();
    await this.kick();
    return this.trouble();
  }

  /**
   * The page is left while the sheet is open: what is still waiting for a pause goes now. Saving
   * goes on without the page.
   */
  leave() {
    if (this.ended) return;
    let waiting = false;
    for (const [questionId, entry] of this.entries) {
      if (!entry.timer) continue;
      clearTimeout(entry.timer);
      entry.timer = undefined;
      this.enqueue(questionId);
      waiting = true;
    }
    if (waiting) void this.kick();
  }

  /** The sheet takes no more answers: nothing more is sent. */
  stop() {
    this.ended = true;
    this.queue.length = 0;
    this.endPause();
    for (const entry of this.entries.values()) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
    }
  }

  private endPause() {
    this.pausedUntil = 0;
    clearTimeout(this.resumeTimer);
    this.resumeTimer = undefined;
  }

  private queueUnsaved() {
    for (const [questionId, entry] of this.entries) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
      if (!AnswerSaver.unsaved(entry) || entry.status.kind === 'refused') continue;
      entry.status = { kind: 'saving' };
      this.enqueue(questionId);
    }
  }

  private trouble(): SaveTrouble | null {
    const refused: string[] = [];
    let stop: Extract<SaveStatus, { kind: 'failed' | 'stopped' }> | undefined;
    for (const [questionId, entry] of this.entries) {
      if (entry.status.kind === 'stopped' || (entry.status.kind === 'failed' && AnswerSaver.unsaved(entry))) {
        stop ??= entry.status;
      } else if (entry.status.kind === 'refused' && AnswerSaver.unsaved(entry)) {
        refused.push(questionId);
      }
    }
    if (stop) {
      return {
        kind: 'stopped',
        message: stop.message,
        waiting: this.unsavedCount(),
        ...(stop.kind === 'failed' && { failure: stop.failure }),
      };
    }
    return refused.length > 0 ? { kind: 'refused', questionIds: refused } : null;
  }

  /** Starts the sending loop unless it runs; resolves when it stops. */
  private kick(): Promise<void> {
    // Started on the next tick, so `loop` is set before the loop can clear it.
    this.loop ??= Promise.resolve().then(() => this.run());
    return this.loop;
  }

  private async run(): Promise<void> {
    try {
      for (;;) {
        if (this.ended || this.paused()) return;
        const questionId = this.queue.shift();
        if (questionId === undefined) return;
        const entry = this.entry(questionId);
        if (entry.timer) continue; // Still typing: its timer queues it again.
        if (!AnswerSaver.unsaved(entry)) {
          if (entry.status.kind === 'saving') {
            entry.status = entry.server.length ? { kind: 'saved' } : { kind: 'idle' };
            this.notify();
          }
          continue;
        }
        const value = [...entry.wanted!];
        entry.status = { kind: 'saving' };
        this.sending = questionId;
        this.notify();
        const outcome = await this.send(questionId, value).catch((): SaveOutcome => ({
          kind: 'failed',
          message: 'Something went wrong. Try again.',
          failure: 'server',
        }));
        this.sending = undefined;
        if (this.ended && outcome.kind !== 'stopped') return;
        if (outcome.kind === 'saved') entry.server = value;
        // The person chose again while this one was on its way: the latest choice counts.
        const moved = !same(entry.wanted ?? entry.server, value);
        if (outcome.kind === 'stopped') {
          entry.status = { kind: 'stopped', message: outcome.message };
          this.stop();
          this.notify();
          return;
        }
        if (outcome.kind === 'failed' && outcome.failure === 'limit') {
          this.pause(outcome.message, questionId);
          this.settle(entry);
          this.notify();
          return;
        }
        if (outcome.kind === 'failed') {
          // The ones waiting behind it would fail the same way: they wait for Try again.
          const failed: SaveStatus = { kind: 'failed', message: outcome.message, failure: outcome.failure };
          for (const waiting of [questionId, ...this.queue.splice(0)]) {
            const other = this.entry(waiting);
            if (AnswerSaver.unsaved(other) && !other.timer) other.status = { ...failed };
          }
          this.settle(entry);
          this.notify();
          return;
        }
        if (outcome.kind === 'refused' && !moved) {
          entry.status = { kind: 'refused', message: outcome.message };
        } else if (AnswerSaver.unsaved(entry)) {
          if (!entry.timer) this.enqueue(questionId);
          entry.status = this.waitingStatus();
        } else {
          entry.status =
            entry.server.length || outcome.kind === 'saved' ? { kind: 'saved' } : { kind: 'idle' };
        }
        this.notify();
      }
    } finally {
      this.loop = null;
    }
  }

  /** A failed request whose question went back to what the server holds: nothing is missing there. */
  private settle(entry: Entry) {
    if (!AnswerSaver.unsaved(entry))
      entry.status = entry.server.length ? { kind: 'saved' } : { kind: 'idle' };
  }

  /** A 429: nothing is sent for a while, then everything waiting goes on by itself. */
  private pause(message: string, questionId: string) {
    this.pausedUntil = Date.now() + this.limitPauseMs;
    this.pauseMessage = message;
    this.enqueue(questionId, true);
    for (const waiting of this.queue) {
      const entry = this.entry(waiting);
      if (AnswerSaver.unsaved(entry)) entry.status = { kind: 'failed', message, failure: 'limit' };
    }
    clearTimeout(this.resumeTimer);
    this.resumeTimer = setTimeout(() => {
      this.resumeTimer = undefined;
      void this.retry();
    }, this.limitPauseMs);
  }
}
