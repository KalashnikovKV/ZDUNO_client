import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { errorMessage } from '../src/api/quizApi';
import {
  AWAITING_MARKS_MAX_AGE_MS,
  findAttempt,
  FINISHED_MAX_AGE_MS,
  forgetAllAttempts,
  forgetAttempt,
  hasSavedAttempts,
  latestAttemptFor,
  markFinished,
  MAX_AGE_MS,
  saveAttempt,
} from '../src/lib/attempts';
import { cleanCode } from '../src/lib/code';
import { wedge } from '../src/lib/dial';
import { verdictFor } from '../src/lib/grade';
import { clock, spoken, useSecondsLeft } from '../src/lib/time';

describe('helpers', () => {
  it('cleans typed codes', () => {
    expect(cleanCode(' ab3-x9k ')).toBe('AB3X9K');
    expect(cleanCode('ABCDEFGH')).toBe('ABCDEF');
  });

  it('formats time', () => {
    expect(clock(65)).toBe('1:05');
    expect(clock(-3)).toBe('0:00');
    expect(spoken(40)).toBe('40 s');
    expect(spoken(120)).toBe('2 min');
    expect(spoken(185)).toBe('3 min 5 s');
  });

  it('draws the timer wedge', () => {
    expect(wedge(0)).toBe('');
    expect(wedge(1)).toContain('a13 13 0 1 1');
    expect(wedge(0.25)).toBe('M20 20L20 7A13 13 0 0 1 33.00 20.00Z');
    expect(wedge(0.75)).toContain('A13 13 0 1 1');
  });

  it('names the grade', () => {
    expect(verdictFor(6, 6)).toBe('Full score');
    expect(verdictFor(5, 6)).toBe('Most answers correct');
    expect(verdictFor(3, 6)).toBe('Some answers correct');
    expect(verdictFor(0, 6)).toBe('Few answers correct');
  });

  it('explains errors in plain words', () => {
    expect(errorMessage({ status: 'FETCH_ERROR', error: 'TypeError' })).toMatch(/No connection/);
    const timeUp = 'Time is up. Answers are no longer accepted.';
    expect(errorMessage({ status: 409, data: { error: { message: timeUp } } })).toBe(timeUp);
    // A 429 keeps the server's words, which say how long to wait; without them, a plain fallback.
    const wait = 'Too many requests for this sheet. Wait 12 s and try again.';
    expect(errorMessage({ status: 429, data: { error: { message: wait } } })).toBe(wait);
    expect(errorMessage({ status: 429, data: {} })).toMatch(/Wait a minute/);
  });
});

describe('saved attempts', () => {
  it('survives broken storage', () => {
    window.localStorage.setItem('zduno.attempts', '{not json');
    expect(findAttempt('x')).toBeUndefined();
    saveAttempt({ attemptId: 'a', token: 't', code: 'ABCDEF', name: 'Pat' });
    expect(findAttempt('a')?.token).toBe('t');
  });

  it('keeps a new sheet usable in this tab when the browser refuses to store it', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    try {
      saveAttempt({ attemptId: 'b', token: 'token-b', code: 'QWERTY', name: 'Bea' });
      expect(findAttempt('b')?.token).toBe('token-b');
      expect(latestAttemptFor('QWERTY')?.name).toBe('Bea');
      forgetAttempt('b');
      expect(findAttempt('b')).toBeUndefined();
    } finally {
      refuse.mockRestore();
    }
  });
  const stored = () =>
    JSON.parse(window.localStorage.getItem('zduno.attempts') ?? '[]') as {
      attemptId: string;
      savedAt?: number;
    }[];

  it('forgets sheets older than a day, on a shared device too', () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now - MAX_AGE_MS - 1);
    try {
      saveAttempt({ attemptId: 'old', token: 'token-old', code: 'ABCDEF', name: 'Yesterday' });
      spy.mockReturnValue(now - MAX_AGE_MS + 60_000);
      saveAttempt({ attemptId: 'recent', token: 'token-recent', code: 'QWERTY', name: 'This morning' });
      spy.mockReturnValue(now);
      expect(findAttempt('old')).toBeUndefined();
      expect(latestAttemptFor('ABCDEF')).toBeUndefined();
      expect(latestAttemptFor('QWERTY')?.name).toBe('This morning');
      // Removed from storage itself, not only hidden.
      expect(stored().map((x) => x.attemptId)).toEqual(['recent']);
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps a handed-in sheet two hours, not a day', () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      saveAttempt({ attemptId: 'done', token: 'token-done', code: 'ABCDEF', name: 'Pat' });
      saveAttempt({ attemptId: 'open', token: 'token-open', code: 'QWERTY', name: 'Pat' });
      markFinished('done');
      spy.mockReturnValue(now + FINISHED_MAX_AGE_MS - 1000);
      expect(findAttempt('done')).toBeDefined();
      spy.mockReturnValue(now + FINISHED_MAX_AGE_MS + 1000);
      expect(findAttempt('done')).toBeUndefined();
      expect(findAttempt('open')).toBeDefined();
      expect(stored().map((x) => x.attemptId)).toEqual(['open']);
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps a handed-in sheet a week while its marks are hidden, then two hours once they show', () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      saveAttempt({ attemptId: 'later', token: 'token-later', code: 'ABCDEF', name: 'Pat' });
      markFinished('later', true);
      // Well past a day and two hours: still here for the marks.
      spy.mockReturnValue(now + AWAITING_MARKS_MAX_AGE_MS - 1000);
      expect(findAttempt('later')).toBeDefined();
      // Seen hidden again: the week still runs from the hand-in, not from now.
      markFinished('later', true);
      spy.mockReturnValue(now + AWAITING_MARKS_MAX_AGE_MS + 1000);
      expect(findAttempt('later')).toBeUndefined();
      expect(stored()).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('starts the two hours when hidden marks are shown at last', () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      saveAttempt({ attemptId: 'later', token: 'token-later', code: 'ABCDEF', name: 'Pat' });
      markFinished('later', true);
      const shown = now + 3 * 24 * 60 * 60 * 1000;
      spy.mockReturnValue(shown);
      markFinished('later', false);
      expect(stored()).toEqual([expect.objectContaining({ attemptId: 'later', finishedAt: shown })]);
      expect(stored()[0]).not.toHaveProperty('awaitingMarks');
      spy.mockReturnValue(shown + FINISHED_MAX_AGE_MS - 1000);
      expect(findAttempt('later')).toBeDefined();
      spy.mockReturnValue(shown + FINISHED_MAX_AGE_MS + 1000);
      expect(findAttempt('later')).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps a week only for a sheet marked as waiting for its marks', () => {
    const now = Date.now();
    window.localStorage.setItem(
      'zduno.attempts',
      JSON.stringify([
        {
          attemptId: 'odd',
          token: 't1',
          code: 'ABCDEF',
          name: 'Pat',
          savedAt: now,
          finishedAt: now,
          awaitingMarks: 'yes',
        },
        { attemptId: 'open', token: 't2', code: 'QWERTY', name: 'Bea', savedAt: now, awaitingMarks: true },
      ]),
    );
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      expect(findAttempt('odd')).toBeDefined();
      // A flag of the wrong type, or on an open sheet, is dropped: the usual limits apply.
      expect(stored()[0]).not.toHaveProperty('awaitingMarks');
      expect(stored()[1]).not.toHaveProperty('awaitingMarks');
      spy.mockReturnValue(now + FINISHED_MAX_AGE_MS + 1000);
      expect(findAttempt('odd')).toBeUndefined();
      expect(findAttempt('open')).toBeDefined();
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps one open sheet per code, and the finished ones', () => {
    saveAttempt({ attemptId: 'first', token: 'token-1', code: 'ABCDEF', name: 'Pat' });
    markFinished('first');
    saveAttempt({ attemptId: 'second', token: 'token-2', code: 'ABCDEF', name: 'Pat' });
    saveAttempt({ attemptId: 'other', token: 'token-o', code: 'QWERTY', name: 'Pat' });
    saveAttempt({ attemptId: 'third', token: 'token-3', code: 'ABCDEF', name: 'Bea' });
    expect(findAttempt('second')).toBeUndefined();
    expect(findAttempt('first')).toBeDefined();
    expect(findAttempt('other')).toBeDefined();
    expect(latestAttemptFor('ABCDEF')?.attemptId).toBe('third');
  });

  it('forgets every sheet on this device at once', () => {
    expect(hasSavedAttempts()).toBe(false);
    saveAttempt({ attemptId: 'a', token: 'token-a', code: 'ABCDEF', name: 'Pat' });
    saveAttempt({ attemptId: 'b', token: 'token-b', code: 'QWERTY', name: 'Bea' });
    expect(hasSavedAttempts()).toBe(true);
    forgetAllAttempts();
    expect(hasSavedAttempts()).toBe(false);
    expect(window.localStorage.getItem('zduno.attempts')).toBeNull();
  });

  it('keeps entries written before savedAt existed, and starts their day now', () => {
    const now = Date.now();
    window.localStorage.setItem(
      'zduno.attempts',
      JSON.stringify([
        { attemptId: 'legacy', token: 'token-legacy', code: 'ABCDEF', name: 'Pat' },
        { attemptId: 'ahead', token: 'token-ahead', code: 'QWERTY', name: 'Bea', savedAt: now + 3_600_000 },
      ]),
    );
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      expect(findAttempt('legacy')?.token).toBe('token-legacy');
      expect(stored()).toEqual([
        expect.objectContaining({ attemptId: 'legacy', savedAt: now }),
        expect.objectContaining({ attemptId: 'ahead', savedAt: now }),
      ]);
      spy.mockReturnValue(now + MAX_AGE_MS + 1);
      expect(findAttempt('legacy')).toBeUndefined();
      expect(findAttempt('ahead')).toBeUndefined();
      expect(stored()).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('time left', () => {
  const at = (ms: number) => new Date(ms).toISOString();

  it('counts from when the response arrived, not from when the page showed it', () => {
    const arrived = Date.now() - 60_000;
    const sync = { serverTime: at(arrived), receivedAt: arrived, deadlineAt: at(arrived + 180_000) };
    const { result } = renderHook(() => useSecondsLeft(sync, true));
    expect(result.current).toBe(120);
  });

  it('trusts the server clock over a wrong device clock', () => {
    const now = Date.now();
    // The server is 5 minutes ahead of this phone; the deadline is 3 minutes after the server's now.
    const server = now + 300_000;
    const sync = { serverTime: at(server), receivedAt: now, deadlineAt: at(server + 180_000) };
    const { result } = renderHook(() => useSecondsLeft(sync, true));
    expect(result.current).toBe(180);
  });

  it('is zero without a clock', () => {
    const { result } = renderHook(() => useSecondsLeft(undefined, false));
    expect(result.current).toBe(0);
  });
});
