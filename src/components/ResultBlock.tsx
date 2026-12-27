import type { Attempt } from '../api/types';
import { canStartAgain } from '../lib/sheet';
import { verdictFor } from '../lib/grade';
import { spoken } from '../lib/time';
import { Mark } from '../ui/Mark';

const printedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Up to this many questions get large bubbles, three to a row. */
const LARGE_BUBBLES = 6;

/**
 * The top of a handed-in sheet: a bubble per question, the score and the server's verdict. What
 * it shows follows the server's `marks`: everything, the score without the marks of each answer,
 * or nothing yet until the organizer closes the quiz.
 */
export function ResultBlock({ attempt }: { attempt: Attempt }) {
  const answered = attempt.questions.filter((q) => q.answer).length;
  const blank = attempt.questions.length - answered;
  const took = attempt.finishedAt
    ? (Date.parse(attempt.finishedAt) - Date.parse(attempt.startedAt)) / 1000
    : 0;
  // The server says why the sheet ended; the browser's clock is not asked.
  const ending =
    attempt.endedBy === 'time_up'
      ? 'Time is up.'
      : attempt.endedBy === 'closed'
        ? 'The organizer closed the quiz before you handed it in.'
        : `Handed in after ${spoken(took)}.`;

  if (attempt.marks === 'hidden' || attempt.score === null) {
    return (
      <section aria-labelledby="result-title" className="result-sheet mt-8">
        <h2 id="result-title" tabIndex={-1} className="text-title font-bold">
          Your sheet is handed in.
        </h2>
        <p className="mt-4 text-lg">Your marks appear here after the organizer closes the quiz.</p>
        <p className="mt-3">
          You answered {answered} of {attempt.questions.length} questions
          {blank ? `, ${blank} left blank` : ''}.
        </p>
        <p>{ending}</p>
      </section>
    );
  }

  const correct =
    attempt.marks === 'shown' ? attempt.questions.filter((q) => q.answer?.correct).length : null;

  return (
    <section aria-labelledby="result-title" className="result-sheet mt-7">
      <dl className="result-print-only mb-6">
        <dt className="caption">Quiz</dt>
        <dd className="text-xl font-semibold">{attempt.quiz.title}</dd>
        <dt className="caption mt-3">Name</dt>
        <dd className="text-lg">
          {attempt.participantName}
          {attempt.participantId ? `, ${attempt.participantId}` : ''}
        </dd>
        <dt className="caption mt-3">Date</dt>
        <dd className="text-lg">{printedDate.format(new Date(attempt.finishedAt ?? attempt.startedAt))}</dd>
      </dl>
      {/* The same marks are read out in the list below. */}
      {attempt.marks === 'shown' && attempt.questions.length > 0 ? (
        <div
          className="score-bubbles mb-7"
          data-many={attempt.questions.length > LARGE_BUBBLES || undefined}
          aria-hidden="true"
        >
          {attempt.questions.map((question) => {
            const kind = !question.answer ? 'blank' : question.answer.correct ? 'tick' : 'cross';
            return (
              <span key={question.id} data-kind={kind}>
                <Mark kind={kind} plain />
              </span>
            );
          })}
        </div>
      ) : null}
      <p
        role="img"
        className="text-score font-bold tracking-tight"
        aria-label={`Score ${attempt.score} of ${attempt.maxScore}`}
      >
        {attempt.score} of {attempt.maxScore}
        <span className="ml-2 text-2xl tracking-normal">{attempt.maxScore === 1 ? 'point' : 'points'}</span>
      </p>
      {attempt.passed === null ? (
        <h2 id="result-title" tabIndex={-1} className="mt-3 text-heading">
          {verdictFor(attempt.score, attempt.maxScore)}
        </h2>
      ) : (
        // The server decided the verdict; this only shows it.
        <h2
          id="result-title"
          tabIndex={-1}
          className="outcome mt-4 text-heading"
          data-passed={attempt.passed}
        >
          <Mark kind={attempt.passed ? 'tick' : 'cross'} plain />
          {attempt.passed ? 'Passed' : 'Not passed'}
        </h2>
      )}
      {attempt.passPercent === null ? null : (
        <p className="mt-3">
          The pass mark is {attempt.passPercent}% of the points.
          {canStartAgain(attempt) ? ' You can take the quiz again.' : ''}
        </p>
      )}
      <p className="mt-3">
        {correct === null
          ? `You answered ${answered} of ${attempt.questions.length} questions`
          : `${correct} of ${attempt.questions.length} questions correct`}
        {blank ? `, ${blank} left blank` : ''}.
      </p>
      {correct === null ? <p>The organizer does not show which answers were correct.</p> : null}
      <p>{ending}</p>
      <button
        type="button"
        className="result-no-print btn btn-quiet mt-2 -ml-3"
        onClick={() => window.print()}
      >
        Print this result
      </button>
    </section>
  );
}
