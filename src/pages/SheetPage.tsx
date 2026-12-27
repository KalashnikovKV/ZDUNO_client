import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { errorStatus, sheetErrorMessage, useGetAttemptQuery } from '../api/quizApi';
import type { DeleteOutcome } from '../components/DeleteSheet';
import { Sheet } from '../components/Sheet';
import { findAttempt, forgetAttempt, markFinished } from '../lib/attempts';
import { useTheme } from '../lib/theme';
import { useDocumentTitle } from '../lib/title';
import { MessageSheet } from './MessageSheet';

export function SheetPage() {
  const attemptId = useParams().attemptId ?? '';
  // A new key per sheet: jumping through history from one sheet to another (same route) must not
  // carry over the device check, the hand-in state or unmarked choices of the previous one.
  return <SheetLoader key={attemptId} attemptId={attemptId} />;
}

function SheetLoader({ attemptId }: { attemptId: string }) {
  const [known] = useState(() => Boolean(findAttempt(attemptId)));
  // The participant deleted the sheet here. From then on it is not read again: without its token
  // a re-read would only count as a wrong token on the server.
  const [deleted, setDeleted] = useState<DeleteOutcome | null>(null);
  const {
    data: attempt,
    error,
    isFetching,
    refetch,
  } = useGetAttemptQuery(attemptId, { skip: !known || deleted !== null, refetchOnReconnect: true });
  const gone = known && !deleted && errorStatus(error) === 404;
  useTheme(gone || deleted ? undefined : attempt?.quiz.theme);
  useDocumentTitle(deleted ? 'Sheet deleted · ZDUNO' : undefined);

  // The server no longer has this sheet (removed by the organizer, or the quiz was deleted):
  // stop offering it on the cover.
  useEffect(() => {
    if (gone) forgetAttempt(attemptId);
  }, [gone, attemptId]);
  // Handed in: a shared device keeps it for a short while only, or a week while the marks are
  // hidden until the quiz closes.
  const finished = Boolean(attempt?.finished);
  const awaitingMarks = attempt?.marks === 'hidden';
  useEffect(() => {
    if (finished) markFinished(attemptId, awaitingMarks);
  }, [finished, awaitingMarks, attemptId]);

  if (deleted === 'deleted') {
    return (
      <MessageSheet title="Your sheet is deleted" focusTitle>
        Your name, answers and score are erased from ZDUNO. The organizer no longer sees this sheet, and this
        device has forgotten it.
      </MessageSheet>
    );
  }
  if (deleted === 'gone') {
    return (
      <MessageSheet title="This sheet is no longer on ZDUNO" focusTitle>
        There was nothing left to delete: the sheet was deleted before, or the organizer removed it. This
        device has forgotten it too.
      </MessageSheet>
    );
  }
  if (gone) {
    return (
      <MessageSheet title="This sheet is no longer available">
        The organizer removed it or deleted the quiz. Enter the quiz code again to start a new sheet.
      </MessageSheet>
    );
  }
  if (!known) {
    return (
      <MessageSheet title="This sheet is not on this device">
        Answer sheets stay in the browser where the quiz was started. Enter the quiz code again to start a new
        sheet.
      </MessageSheet>
    );
  }
  // A sheet already on screen stays there when a later re-read fails (a lost connection).
  if (attempt) return <Sheet attempt={attempt} reload={() => void refetch()} onDeleted={setDeleted} />;
  if (error) {
    return (
      <MessageSheet
        title="Could not load your sheet"
        action={
          <button
            type="button"
            className="btn btn-primary btn-big"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            {isFetching ? 'Loading…' : 'Try again'}
          </button>
        }
      >
        {sheetErrorMessage(error)}
      </MessageSheet>
    );
  }
  return <MessageSheet title="Loading your sheet…" busy />;
}
