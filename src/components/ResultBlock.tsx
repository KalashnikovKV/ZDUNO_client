import type { Attempt } from '../api/quizApi';
import { verdictFor } from '../lib/grade';
import { spoken } from '../lib/time';
import { PenRing } from '../ui/PenMark';

const printedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * The graded top of the sheet: the score circled in red pen, and the server's verdict stamped
 * beside it. What it shows follows the server's `marks`: everything, the score without the marks
 * of each answer, or nothing yet until the organizer closes the quiz.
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
      <section
        aria-labelledby="result-title"
        className="result-sheet border-t-2 border-rule px-5 py-8 sm:px-10"
      >
        <h2 id="result-title" tabIndex={-1} className="text-3xl">
          Your sheet is handed in.
        </h2>
        <p className="mt-3 max-w-[60ch]">Your marks appear here after the organizer closes the quiz.</p>
        <p className="mt-1 text-graphite-soft">
          You answered {answered} of {attempt.questions.length} questions
          {blank ? `, ${blank} left blank` : ''}.
        </p>
        <p className="text-graphite-soft">{ending}</p>
      </section>
    );
  }

  const correct =
    attempt.marks === 'shown' ? attempt.questions.filter((q) => q.answer?.correct).length : null;

  return (
    <section
      aria-labelledby="result-title"
      className="result-sheet flex flex-wrap items-center gap-x-8 gap-y-4 border-t-2 border-rule px-5 py-8 sm:px-10"
    >
      <dl className="result-print-only">
        <dt className="label">Quiz</dt>
        <dd className="text-xl leading-snug">{attempt.quiz.title}</dd>
        <dt className="label mt-3">Name</dt>
        <dd className="text-lg">
          {attempt.participantName}
          {attempt.participantId ? ` · ${attempt.participantId}` : ''}
        </dd>
        <dt className="label mt-3">Date</dt>
        <dd className="tabular text-lg">
          {printedDate.format(new Date(attempt.finishedAt ?? attempt.startedAt))}
        </dd>
      </dl>
      <div className="relative grid h-28 w-40 flex-none place-items-center">
        <PenRing className="absolute inset-0 h-full w-full" />
        <p
          className="pen tabular text-[3.75rem]"
          aria-label={`Score ${attempt.score} of ${attempt.maxScore}`}
        >
          {attempt.score}/{attempt.maxScore}
        </p>
      </div>
      <div className="min-w-0">
        {attempt.passed === null ? (
          <h2 id="result-title" tabIndex={-1} className="text-3xl">
            {verdictFor(attempt.score, attempt.maxScore)}
          </h2>
        ) : (
          // The server decided the verdict; the stamp only shows it. A fail stays in graphite.
          <h2 id="result-title" tabIndex={-1} className="stamp text-2xl" data-passed={attempt.passed}>
            {attempt.passed ? 'Passed' : 'Not passed'}
          </h2>
        )}
        {attempt.passPercent === null ? null : (
          <p className="mt-3">
            The pass mark is {attempt.passPercent}% of the points.
            {attempt.passed === false ? ' You can take the quiz again.' : ''}
          </p>
        )}
        <p className="mt-1 text-graphite-soft">
          {correct === null
            ? `You answered ${answered} of ${attempt.questions.length} questions`
            : `${correct} of ${attempt.questions.length} questions correct`}
          {blank ? `, ${blank} left blank` : ''}.
        </p>
        {correct === null ? (
          <p className="text-graphite-soft">The organizer does not show which answers were correct.</p>
        ) : null}
        <p className="text-graphite-soft">{ending}</p>
        <button
          type="button"
          className="result-no-print btn btn-secondary mt-4"
          onClick={() => window.print()}
        >
          Print this result
        </button>
      </div>
    </section>
  );
}
