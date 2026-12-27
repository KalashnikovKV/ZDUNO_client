import { skipToken } from '@reduxjs/toolkit/query';
import { useEffect, useState } from 'react';
import { errorStatus } from '../api/errors';
import { useGetAttemptQuery } from '../api/quizApi';
import type { Attempt } from '../api/types';
import type { DeleteOutcome } from '../components/DeleteSheet';
import { forgetAttempt, latestAttemptFor, markFinished } from './attempts';
import { useSecondsLeft } from './time';

/**
 * Keeps what this device remembers of a sheet in step with the server. Gone there (the organizer
 * removed it or deleted the quiz): it is forgotten here too. Handed in: a shared device keeps it
 * for a short while only, or a week while the server hides its marks until the quiz closes.
 */
export function useAttemptRecord(attemptId: string | undefined, attempt: Attempt | undefined, gone: boolean) {
  useEffect(() => {
    if (attemptId && gone) forgetAttempt(attemptId);
  }, [attemptId, gone]);
  const finished = Boolean(attempt?.finished);
  const awaitingMarks = attempt?.marks === 'hidden';
  useEffect(() => {
    if (attemptId && finished) markFinished(attemptId, awaitingMarks);
  }, [attemptId, finished, awaitingMarks]);
}

/** The sheet this device started last for a code, and what became of it since. */
export function useEarlierSheet(code: string) {
  const [saved, setSaved] = useState(() => latestAttemptFor(code));
  const [deleted, setDeleted] = useState<DeleteOutcome | null>(null);
  // Read afresh on every visit: a cached copy may say "open" for a sheet handed in since.
  const { data, error } = useGetAttemptQuery(saved?.attemptId ?? skipToken, {
    refetchOnMountOrArgChange: true,
  });
  // A skipped query keeps its last data: once the sheet is forgotten, it says nothing more here.
  const attempt = saved ? data : undefined;
  const gone = errorStatus(error) === 404;
  useAttemptRecord(saved?.attemptId, attempt, gone);
  const unfinished = Boolean(attempt && !attempt.finished);
  const secondsLeft = useSecondsLeft(attempt, unfinished);
  // Time may have run out though the server has not closed the sheet yet (grace period).
  const open = unfinished && secondsLeft > 0;
  return {
    /** This device's record of the sheet; undefined when there is none to offer. */
    saved: gone ? undefined : saved,
    attempt,
    secondsLeft,
    /** It still takes answers. */
    open,
    /** It is over: handed in, or out of time. */
    over: Boolean(attempt) && !open,
    /** It was deleted from here just now. */
    deleted,
    /** The server erased it (or no longer had it); quizApi already forgot its token. */
    onDeleted: (outcome: DeleteOutcome) => {
      setSaved(undefined);
      setDeleted(outcome);
    },
    /** A shared device: the sheet is someone else's. Drops its token from this device. */
    forget: () => {
      if (saved) forgetAttempt(saved.attemptId);
      setSaved(undefined);
    },
  };
}
