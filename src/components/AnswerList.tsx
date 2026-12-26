import type { Attempt } from '../api/quizApi';
import { markOf, ownAnswer, points } from '../lib/sheet';
import { Mark } from '../ui/Mark';

/**
 * The handed-in sheet, question by question: what was asked and what this person answered, with
 * the server's mark if it shows one. It never says what the correct answer was: a quiz is often
 * run again, and the owner of ZDUNO decided participants do not see it.
 */
export function AnswerList({ attempt }: { attempt: Attempt }) {
  const shown = attempt.marks === 'shown';
  return (
    <ol aria-label="Questions" className="mt-7 rounded-card bg-surface px-5 py-2">
      {attempt.questions.map((question, index) => {
        const correct = markOf(question, shown);
        const answer = ownAnswer(question);
        return (
          <li key={question.id} className={`flex gap-3.5 py-3.5 ${index ? 'border-t border-ink/12' : ''}`}>
            {!shown ? (
              <span className="q-num text-ink-soft">{index + 1}</span>
            ) : correct === null ? (
              <Mark kind="blank" label="No answer" className="h-6.5 w-6.5" />
            ) : (
              <Mark
                kind={correct ? 'tick' : 'cross'}
                label={correct ? `Correct, ${points(question.points)}` : 'Not correct, 0 points'}
                className="h-6.5 w-6.5"
              />
            )}
            <div className="min-w-0 break-words">
              <h3 className="font-normal tracking-normal text-wrap">{question.prompt}</h3>
              {answer ? (
                <p className="mt-0.5 font-semibold">{answer}</p>
              ) : (
                <p className="mt-0.5 text-ink-soft" aria-hidden={shown || undefined}>
                  No answer
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
