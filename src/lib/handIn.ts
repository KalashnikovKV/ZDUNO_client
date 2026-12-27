import { useEffect, useRef, useState } from 'react';
import type { SerializedError } from '@reduxjs/toolkit';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';
import { useFinishMutation } from '../api/quizApi';
import { errorStatus } from '../api/errors';
import type { Attempt } from '../api/types';
import type { Answering, UnsentTrouble } from './answering';
import type { GoTo } from './questionFocus';

/**
 * Handing the sheet in: when the person asks, with whatever the server does not have yet sent
 * first, and by itself at 0:00.
 */
export function useHandIn({
  attempt,
  answering,
  timeUp,
  reload,
  goTo,
  focusHandIn,
}: {
  attempt: Attempt;
  answering: Answering;
  timeUp: boolean;
  reload: () => void;
  goTo: GoTo;
  /** Puts focus on the hand-in button, to try again. */
  focusHandIn: () => void;
}) {
  const [finish, finishing] = useFinishMutation();
  // Chosen answers are being marked (or saved) on the way to handing in.
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState<UnsentTrouble | null>(null);
  // Asked once more, because questions are still blank.
  const [confirming, setConfirming] = useState(false);
  const pending = sending || finishing.isLoading;
  const { inFlight, sendAtTimeUp } = answering;
  const autoFinished = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);
  const [retries, setRetries] = useState(0);

  // Chosen but unmarked answers are marked first: a participant who skipped Mark answer still
  // gets them counted. Saved as you go, what is not saved yet goes first. If one is refused, the
  // sheet stays open and the question says why.
  async function handIn() {
    if (pending) return;
    setTrouble(null);
    if (answering.sendRest) {
      setSending(true);
      const found = await answering.sendRest();
      setSending(false);
      if (found) {
        setConfirming(false);
        setTrouble(found);
        if (found.kind === 'refused') goTo(found.questionIds[0]!, 'field');
        else focusHandIn();
        return;
      }
    }
    // Handing in a sheet the organizer has removed: re-read it, and the page says it is gone.
    finish(attempt.id)
      .unwrap()
      .catch((error: FetchBaseQueryError | SerializedError) => {
        if (errorStatus(error) === 404) reload();
      });
  }

  // Time is up: hand the sheet in, as the server would. If that fails (offline, a server
  // hiccup), try again shortly instead of leaving a sheet at 0:00 without a grade. An answer still
  // on its way goes first: handed in before it lands, the sheet would refuse it. Saved as you go,
  // what still waits to be saved goes first too (the server takes it in its grace seconds); the
  // sheet is handed in whatever came of it.
  useEffect(() => {
    if (!timeUp || attempt.finished || autoFinished.current || inFlight) return;
    autoFinished.current = true;
    void sendAtTimeUp().then(() =>
      finish(attempt.id)
        .unwrap()
        .catch((error: FetchBaseQueryError | SerializedError) => {
          // A refusal, not a hiccup (gone, closed, not this device's sheet): re-read the sheet and
          // show what the server says. Only a lost connection or a server error is worth retrying.
          const status = errorStatus(error);
          if (typeof status === 'number' && status < 500 && status !== 408 && status !== 429) return reload();
          retryTimer.current = window.setTimeout(() => {
            autoFinished.current = false;
            setRetries((count) => count + 1);
          }, 5000);
        }),
    );
  }, [timeUp, attempt.finished, attempt.id, finish, reload, retries, inFlight, sendAtTimeUp]);
  useEffect(() => () => window.clearTimeout(retryTimer.current), []);

  return { handIn, pending, confirming, setConfirming, trouble, error: finishing.error };
}

export type HandIn = ReturnType<typeof useHandIn>;
