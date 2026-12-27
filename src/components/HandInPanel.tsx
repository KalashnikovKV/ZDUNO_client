import type { RefObject } from 'react';
import { errorStatus, lostConnection, sheetErrorMessage } from '../api/errors';
import type { Attempt } from '../api/types';
import type { Answering } from '../lib/answering';
import type { HandIn } from '../lib/handIn';
import type { GoTo } from '../lib/questionFocus';

const DONE_EARLY = {
  instant: ['Done early? Hand in the sheet to see your score.', 'All questions are marked.'],
  on_hand_in: [
    'Done early? Hand in the sheet to see your score.',
    'All questions are answered. Hand in the sheet to see your score.',
  ],
  after_close: [
    'Done early? Hand in the sheet. Your marks appear after the organizer closes the quiz.',
    'All questions are answered. Your marks appear after the organizer closes the quiz.',
  ],
} as const;

/** "Question 3", "Questions 2 and 5", "Questions 1, 4 and 6". */
function questionNumbers(numbers: number[]): string {
  if (numbers.length === 1) return `Question ${numbers[0]}`;
  return `Questions ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

/** The bottom of an open sheet: hand it in, be asked about blank questions, hear what stopped it. */
export function HandInPanel({
  attempt,
  answering,
  handingIn,
  blank,
  buttonRef,
  goTo,
}: {
  attempt: Attempt;
  answering: Answering;
  handingIn: HandIn;
  /** Questions without an answer. */
  blank: number;
  buttonRef: RefObject<HTMLButtonElement | null>;
  goTo: GoTo;
}) {
  const { handIn, pending, confirming, setConfirming, trouble, error } = handingIn;
  const { unmarked, words } = answering;
  const otherBlank = blank - unmarked.length;
  const numberOf = (questionId: string) => attempt.questions.findIndex((q) => q.id === questionId) + 1;

  function showFirstUnmarked() {
    const first = unmarked[0];
    if (!first) return;
    setConfirming(false);
    goTo(first.id, 'mark');
  }

  return (
    <>
      {confirming && blank > 0 ? (
        <div className="notice grid gap-3">
          <p role="status">
            {unmarked.length > 0
              ? `${
                  unmarked.length === 1
                    ? 'One chosen answer is not marked yet. Handing in marks it too.'
                    : `${unmarked.length} chosen answers are not marked yet. Handing in marks them too.`
                }${
                  otherBlank > 0
                    ? ` ${otherBlank === 1 ? 'One more question is' : `${otherBlank} more questions are`} blank.`
                    : ''
                }`
              : `${blank === 1 ? 'One question is' : `${blank} questions are`} still blank. Blank answers score 0.`}
          </p>
          {unmarked.length > 0 ? (
            <button type="button" className="btn btn-secondary whitespace-normal" onClick={showFirstUnmarked}>
              Show the first unmarked answer
            </button>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={() => void handIn()}
              disabled={pending}
            >
              {pending ? 'Handing in…' : 'Hand in anyway'}
            </button>
            <button type="button" className="btn btn-quiet flex-1" onClick={() => setConfirming(false)}>
              Keep answering
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            ref={buttonRef}
            type="button"
            className={`btn ${blank ? 'btn-quiet w-full' : 'btn-primary btn-big'}`}
            onClick={() => (blank ? setConfirming(true) : void handIn())}
            disabled={pending}
          >
            {pending ? 'Handing in…' : 'Hand in the sheet'}
          </button>
          <p className="mt-1 text-center text-small text-ink-soft">
            {DONE_EARLY[attempt.feedback][blank ? 0 : 1]}
          </p>
        </>
      )}
      {trouble?.kind === 'refused' ? (
        <div className="notice mt-3">
          <p role="alert" className="font-medium text-wrong">
            {questionNumbers(trouble.questionIds.map(numberOf))} could not be{' '}
            {answering.kind === 'saved' ? 'saved' : 'marked'}, so the sheet is not handed in yet. Change or
            clear {trouble.questionIds.length === 1 ? 'that answer' : 'those answers'} as the question says,
            then hand in again.
          </p>
          <button
            type="button"
            className="btn btn-quiet -mx-3"
            onClick={() => goTo(trouble.questionIds[0]!, 'field')}
          >
            Go to question {numberOf(trouble.questionIds[0]!)}
          </button>
        </div>
      ) : trouble?.kind === 'stopped' ? (
        <p role="alert" className="notice mt-3 font-medium text-wrong">
          {trouble.message} The sheet is not handed in yet, and{' '}
          {trouble.waiting === 1
            ? `your ${words.unsent} is kept`
            : `your ${trouble.waiting} ${words.unsent}s are kept`}
          : press Hand in the sheet again{trouble.retry}.
        </p>
      ) : error ? (
        <p role="alert" className="notice mt-3 font-medium text-wrong">
          {sheetErrorMessage(error)}
          {errorStatus(error) === 429 || lostConnection(error) ? ` ${words.safe}` : ''}
        </p>
      ) : null}
    </>
  );
}
