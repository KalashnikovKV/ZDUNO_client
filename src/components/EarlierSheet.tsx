import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Attempt, EndedBy } from '../api/types';
import type { SavedAttempt } from '../lib/attempts';
import { spoken } from '../lib/time';
import { DeleteSheet, type DeleteOutcome } from './DeleteSheet';

const ENDED_ON_COVER: Record<EndedBy, string> = {
  handed_in: 'You handed in this quiz',
  time_up: 'Time ran out on your sheet',
  closed: 'The quiz closed before you handed in your sheet',
};

/** The same, short, for a sheet whose marks come after the quiz closes. */
const ENDED_SHORT: Record<EndedBy, string> = {
  handed_in: 'Handed in',
  time_up: 'Time ran out',
  closed: 'Quiz closed',
};

/** The sheet this device started before: continue it while it is open, or look at the grade. */
export function EarlierSheet({
  saved,
  attempt,
  secondsLeft,
  onForget,
  onDeleted,
}: {
  saved: SavedAttempt;
  attempt?: Attempt;
  secondsLeft: number;
  onForget: () => void;
  onDeleted: (outcome: DeleteOutcome) => void;
}) {
  const link = `/a/${saved.attemptId}`;
  if (attempt && !attempt.finished)
    return <OpenSheet attempt={attempt} link={link} secondsLeft={secondsLeft} onForget={onForget} />;
  // Handed in, the marks still hidden by the server until the organizer closes the quiz. The cover
  // re-reads the sheet on every visit, so they show here once the quiz is closed.
  const awaiting = attempt?.finished && (attempt.marks === 'hidden' || attempt.score === null);
  return (
    <div className="notice mt-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {awaiting ? (
          <div className="min-w-0 break-words">
            <p className="font-semibold">
              {ENDED_SHORT[attempt.endedBy ?? 'handed_in']}, marks after the quiz closes
            </p>
            <p>Sheet of {attempt.participantName}. Come back here then to see your marks.</p>
          </div>
        ) : (
          <p className="min-w-0 break-words">
            {attempt?.finished
              ? `${ENDED_ON_COVER[attempt.endedBy ?? 'handed_in']} as ${attempt.participantName}: ${attempt.score} of ${attempt.maxScore} points.`
              : `You started this quiz as ${saved.name}.`}
          </p>
        )}
        <Link to={link} className="btn btn-secondary">
          {awaiting ? 'See my sheet' : attempt?.finished ? 'See my result' : 'Open my sheet'}
        </Link>
      </div>
      <ForgetButton onForget={onForget}>
        {attempt?.finished ? (
          // A handed-in sheet can be erased for good, not only forgotten here.
          <DeleteSheet
            attemptId={saved.attemptId}
            participantName={attempt.participantName}
            score={attempt.score}
            maxScore={attempt.maxScore}
            onDeleted={onDeleted}
            className="-mx-2"
          />
        ) : null}
      </ForgetButton>
    </div>
  );
}

function OpenSheet({
  attempt,
  link,
  secondsLeft,
  onForget,
}: {
  attempt: Attempt;
  link: string;
  secondsLeft: number;
  onForget: () => void;
}) {
  const answered = attempt.questions.filter((question) => question.answer !== null).length;
  const timeUp = secondsLeft === 0;
  return (
    <div className="notice mt-7">
      <p className="font-semibold">{timeUp ? 'Your time is up' : 'Your sheet is still open'}</p>
      <p className="break-words">
        {attempt.participantName}, {answered} of {attempt.questions.length} answered
        {timeUp ? '. Open the sheet to see your result.' : `, ${spoken(secondsLeft)} left.`}
      </p>
      <Link to={link} className={`btn mt-3 w-full ${timeUp ? 'btn-secondary' : 'btn-primary'}`}>
        {timeUp ? 'See my result' : 'Open my sheet'}
      </Link>
      <ForgetButton onForget={onForget} />
    </div>
  );
}

/**
 * For a shared phone or kiosk: the next person removes the previous person's sheet from it.
 * It sits right under the main button, so it asks once before forgetting.
 */
function ForgetButton({ onForget, children }: { onForget: () => void; children?: React.ReactNode }) {
  const [asking, setAsking] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (asking) confirmRef.current?.focus();
    else if (answered.current) askRef.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1">
        <button
          ref={askRef}
          type="button"
          className="btn btn-quiet -mx-2 whitespace-normal"
          onClick={() => setAsking(true)}
        >
          Not you? Forget this sheet
        </button>
        {children}
      </div>
    );
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <p className="mr-auto">Forget this sheet on this device? The organizer keeps it.</p>
      <button ref={confirmRef} type="button" className="btn btn-secondary" onClick={onForget}>
        Forget the sheet
      </button>
      <button
        type="button"
        className="btn btn-quiet"
        onClick={() => {
          answered.current = true;
          setAsking(false);
        }}
      >
        Keep it
      </button>
    </div>
  );
}

/** Where the earlier sheet was, once it is deleted from here. */
export function DeletedNote({ outcome }: { outcome: DeleteOutcome }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // The dialog and its button are gone: the note in their place takes focus and is read out.
    ref.current?.focus();
  }, []);
  return (
    <p ref={ref} tabIndex={-1} role="status" className="notice mt-7">
      {outcome === 'deleted'
        ? 'Your sheet is deleted. Your name, answers and score are erased from ZDUNO, and the organizer no longer sees them.'
        : 'This sheet was already deleted, so nothing is left of it on ZDUNO. This device has forgotten it too.'}
    </p>
  );
}
