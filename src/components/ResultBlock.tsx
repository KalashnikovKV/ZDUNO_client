import type { Attempt } from '../api/quizApi';
import { verdictFor } from '../lib/grade';
import { spoken } from '../lib/time';
import { PenRing } from '../ui/PenMark';

const printedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** The graded top of the sheet: the score circled in red pen, and the server's verdict stamped beside it. */
export function ResultBlock({ attempt }: { attempt: Attempt }) {
  const correct = attempt.questions.filter((q) => q.answer?.correct).length;
  const blank = attempt.questions.filter((q) => !q.answer).length;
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

  return (
    <section
      aria-labelledby="result-title"
      className="result-sheet flex flex-wrap items-center gap-x-8 gap-y-4 border-t-2 border-graphite px-5 py-8 sm:px-10"
    >
      <dl className="result-print-only">
        <dt className="label">Quiz</dt>
        <dd className="text-xl leading-snug">{attempt.quiz.title}</dd>
        <dt className="label mt-3">Name</dt>
        <dd className="text-lg">{attempt.participantName}</dd>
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
          {correct} of {attempt.questions.length} questions correct
          {blank ? `, ${blank} left blank` : ''}.
        </p>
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
