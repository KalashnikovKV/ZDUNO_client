import type { Attempt } from '../api/quizApi';
import { verdictFor } from '../lib/grade';
import { spoken } from '../lib/time';
import { PenRing } from '../ui/PenMark';

/** The graded top of the sheet: the score circled in red pen. */
export function ResultBlock({ attempt }: { attempt: Attempt }) {
  const right = attempt.questions.filter((q) => q.answer?.correct).length;
  const blank = attempt.questions.filter((q) => !q.answer).length;
  const took = attempt.finishedAt
    ? (Date.parse(attempt.finishedAt) - Date.parse(attempt.startedAt)) / 1000
    : 0;
  // The server says why the sheet ended; the browser's clock is not asked.
  const ending =
    attempt.endedBy === 'time_up'
      ? 'Time ran out.'
      : attempt.endedBy === 'closed'
        ? 'The organizer closed the quiz before you handed it in.'
        : `Handed in after ${spoken(took)}.`;

  return (
    <section
      aria-labelledby="result-title"
      className="flex flex-wrap items-center gap-x-8 gap-y-4 border-t-2 border-graphite px-5 py-8 sm:px-10"
    >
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
        <h2 id="result-title" tabIndex={-1} className="text-3xl">
          {attempt.passed === null
            ? verdictFor(attempt.score, attempt.maxScore)
            : attempt.passed
              ? 'Passed'
              : 'Not passed this time'}
        </h2>
        {attempt.passPercent === null ? null : (
          <p className="mt-1">
            The pass mark is {attempt.passPercent}% of the points.
            {attempt.passed === false ? ' You can take the quiz again.' : ''}
          </p>
        )}
        <p className="mt-1 text-graphite-soft">
          {right} of {attempt.questions.length} questions right
          {blank ? `, ${blank} left blank` : ''}.
        </p>
        <p className="text-graphite-soft">{ending}</p>
      </div>
    </section>
  );
}
