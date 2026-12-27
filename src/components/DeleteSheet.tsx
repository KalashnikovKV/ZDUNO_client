import { useState } from 'react';
import { useDeleteAttemptMutation } from '../api/quizApi';
import { errorStatus, lostConnection, sheetErrorMessage } from '../api/errors';
import { ConfirmDialog } from '../ui/ConfirmDialog';

/** What became of the sheet: erased just now, or the server no longer had it (404). */
export type DeleteOutcome = 'deleted' | 'gone';

interface DeleteSheetProps {
  attemptId: string;
  participantName: string;
  /** Null while the server keeps the marks hidden: the dialog names no points then. */
  score: number | null;
  maxScore: number;
  /** On the result screen the print button is right there: suggest printing first. */
  offerPrint?: boolean;
  onDeleted: (outcome: DeleteOutcome) => void;
  className?: string;
}

/**
 * The participant's right to erase their own sheet. Asks first, in a native dialog, and says
 * exactly what goes: the sheet with the name, every answer and the score, from ZDUNO and from the
 * organizer's results. The API forgets nothing it was not asked to; this device forgets the
 * sheet too (quizApi.deleteAttempt).
 */
export function DeleteSheet({
  attemptId,
  participantName,
  score,
  maxScore,
  offerPrint,
  onDeleted,
  className = '',
}: DeleteSheetProps) {
  const [open, setOpen] = useState(false);
  const [remove, removing] = useDeleteAttemptMutation();

  async function confirm() {
    if (removing.isLoading) return;
    const result = await remove(attemptId);
    if (!('error' in result)) return onDeleted('deleted');
    // Same answer for a sheet deleted before, removed by the organizer or never this token's.
    if (errorStatus(result.error) === 404) onDeleted('gone');
  }

  const error = removing.error && errorStatus(removing.error) !== 404 ? removing.error : undefined;
  const nothingLost =
    errorStatus(error) === 429
      ? ' Nothing was deleted yet.'
      : lostConnection(error)
        ? ' Your sheet may not be deleted yet: try again to make sure.'
        : '';

  return (
    <>
      <button
        type="button"
        className={`btn btn-quiet whitespace-normal ${className}`}
        onClick={() => {
          removing.reset();
          setOpen(true);
        }}
      >
        Delete my sheet
      </button>
      <ConfirmDialog
        open={open}
        title="Delete your sheet?"
        confirmLabel="Delete my sheet"
        cancelLabel="Keep my sheet"
        busyLabel="Deleting…"
        tone="danger"
        busy={removing.isLoading}
        error={error ? `${sheetErrorMessage(error)}${nothingLost}` : undefined}
        onConfirm={() => void confirm()}
        onCancel={() => setOpen(false)}
      >
        <p>
          ZDUNO erases the sheet of <strong className="font-semibold text-ink">{participantName}</strong>: the
          name, every answer and the score{score === null ? '' : ` (${score} of ${maxScore} points)`}. The
          organizer no longer sees it in the results, only that one more sheet was deleted, and this device
          forgets it too.
        </p>
        <p>
          This cannot be undone. A results file the organizer downloaded before stays with them.
          {offerPrint ? ' To keep your result, print it first.' : ''}
        </p>
      </ConfirmDialog>
    </>
  );
}
