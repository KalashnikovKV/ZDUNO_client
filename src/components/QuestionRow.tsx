import { useEffect, useId, useRef, useState } from 'react';
import {
  alreadyMarked,
  answerKey,
  errorStatus,
  sheetErrorMessage,
  useAnswerMutation,
  type SheetQuestion,
} from '../api/quizApi';
import { questionFormId } from '../lib/sheet';
import { PenMark } from '../ui/PenMark';

const LETTERS = 'ABCDEFGHIJ';

const HOW_TO: Record<SheetQuestion['type'], string> = {
  single: 'Choose one',
  multiple: 'Choose all that apply',
  text: 'Type the answer',
};

interface QuestionRowProps {
  attemptId: string;
  number: number;
  question: SheetQuestion;
  /** The sheet is handed in or time is up. */
  locked: boolean;
  /**
   * Called when a choice is made or cleared but not yet marked (null), so the sheet can warn about
   * it and mark it on hand-in.
   */
  onDraft?: (questionId: string, response: string[] | null) => void;
}

/** One question of the answer sheet: timing mark, prompt, bubbles or a text line, grading. */
export function QuestionRow({ attemptId, number, question, locked, onDraft }: QuestionRowProps) {
  const uid = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  // Shared with the sheet: handing in marks a chosen answer too, and its state shows here.
  const [mark, { isLoading, error: markError, reset }] = useAnswerMutation({
    fixedCacheKey: answerKey(attemptId, question.id),
  });
  const answered = question.answer !== null;
  // Recorded before, its reply lost: the sheet is re-read and brings the grade; until then, wait.
  const waiting = !answered && alreadyMarked(markError);
  const error = alreadyMarked(markError) ? undefined : markError;
  // A typed answer the server refused (400: hidden characters, too long): the fix is in the line,
  // so the server's words go under it. Other errors (429, offline) sit by the button.
  const lineError =
    question.type === 'text' && errorStatus(error) === 400 ? sheetErrorMessage(error) : undefined;
  const busy = isLoading || waiting;
  const disabled = locked || answered || busy;
  // Mark answer is replaced by the grade (or disabled while marking), so focus would drop to the
  // top of the page. It stays in this question: on the grade, or back on the button after an error.
  const pressed = useRef(false);
  const verdictRef = useRef<HTMLSpanElement>(null);
  const markRef = useRef<HTMLButtonElement>(null);
  const blankRef = useRef<HTMLSpanElement>(null);
  const lineRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // The grade lands in the sheet just after the request settles: wait for it or for an error.
    if (!pressed.current || busy || (!answered && !error)) return;
    pressed.current = false;
    // A refused typed answer is fixed in its line. Time ran out while marking: the button gave
    // way to "blank", so focus lands there instead.
    (answered
      ? verdictRef.current
      : lineError && !locked
        ? lineRef.current
        : (markRef.current ?? blankRef.current)
    )?.focus();
  }, [answered, busy, error, lineError, locked]);
  const chosen = question.answer?.response ?? (question.type === 'text' ? [typed] : selected);
  const ready = question.type === 'text' ? typed.trim().length > 0 : selected.length > 0;
  const promptId = `${uid}-prompt`;

  function toggle(optionId: string) {
    reset();
    const next =
      question.type === 'single'
        ? [optionId]
        : selected.includes(optionId)
          ? selected.filter((id) => id !== optionId)
          : [...selected, optionId];
    setSelected(next);
    onDraft?.(question.id, next.length > 0 ? next : null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || disabled) return;
    pressed.current = true;
    await mark({
      attemptId,
      questionId: question.id,
      response: question.type === 'text' ? [typed.trim()] : selected,
    });
  }

  return (
    <li className="relative grid grid-cols-[3.25rem_1fr] border-t border-form-line sm:grid-cols-[4rem_1fr]">
      <span
        className="timing-mark timing-mark--edge"
        data-filled={answered || undefined}
        aria-hidden="true"
      />
      <div className="flex flex-col items-center gap-3 pt-5">
        <span className="condensed tabular text-[1.75rem] leading-none font-bold text-form">{number}</span>
        <span className="score-box" aria-hidden="true">
          {question.answer ? (
            <span className="pen text-[1.75rem]">{question.answer.correct ? question.points : 0}</span>
          ) : null}
        </span>
        <span className="label text-xs">/ {question.points}</span>
      </div>

      <form
        id={questionFormId(question.id)}
        onSubmit={submit}
        className="min-w-0 scroll-mt-20 py-6 pr-5 sm:pr-10"
        aria-labelledby={promptId}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id={promptId} className="max-w-[60ch] text-[1.1875rem] sm:text-xl">
            {question.prompt}
          </h2>
          <p className="label">{HOW_TO[question.type]}</p>
        </div>

        {question.type === 'text' ? (
          <div className="mt-4 max-w-md">
            <label htmlFor={`${uid}-text`} className="sr-only">
              Your answer
            </label>
            <input
              ref={lineRef}
              id={`${uid}-text`}
              className="input input-line"
              aria-invalid={lineError ? true : undefined}
              aria-describedby={lineError ? `${uid}-text-error` : undefined}
              value={chosen[0] ?? ''}
              onChange={(event) => {
                reset();
                setTyped(event.target.value);
                const trimmed = event.target.value.trim();
                onDraft?.(question.id, trimmed ? [trimmed] : null);
              }}
              disabled={disabled}
              maxLength={200}
              autoComplete="off"
              placeholder="Your answer"
            />
            {lineError ? (
              <p id={`${uid}-text-error`} role="alert" className="mt-1.5 text-sm text-pen">
                {lineError}
              </p>
            ) : null}
          </div>
        ) : (
          <fieldset className="band-rows mt-3 grid" disabled={disabled}>
            <legend className="sr-only">{HOW_TO[question.type]}</legend>
            {question.options.map((option, index) => {
              const isChosen = chosen.includes(option.id);
              return (
                <label
                  key={option.id}
                  className={`choice-row flex items-center gap-3 px-2 py-1.5 ${disabled ? '' : 'cursor-pointer'}`}
                >
                  <input
                    type={question.type === 'single' ? 'radio' : 'checkbox'}
                    name={`${uid}-choice`}
                    value={option.id}
                    checked={isChosen}
                    onChange={() => toggle(option.id)}
                    className="peer sr-only"
                  />
                  <span className="relative inline-flex">
                    <span
                      className="bubble peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-form"
                      data-marked={isChosen || undefined}
                      data-shape={question.type === 'multiple' ? 'square' : undefined}
                      aria-hidden="true"
                    >
                      <span>{LETTERS[index]}</span>
                    </span>
                    {question.answer && isChosen ? (
                      <PenMark kind={question.answer.correct ? 'tick' : 'cross'} className="pen-on-bubble" />
                    ) : null}
                  </span>
                  <span className="min-w-0">{option.text}</span>
                </label>
              );
            })}
          </fieldset>
        )}

        <div className="mt-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
          {question.answer ? (
            <Verdict ref={verdictRef} correct={question.answer.correct} points={question.points} />
          ) : locked ? (
            <span ref={blankRef} tabIndex={-1} className="flex items-center gap-2 outline-offset-4">
              <PenMark kind="cross" label="No answer" className="h-10 w-10" />
              <span className="pen text-[2.25rem]" aria-hidden="true">
                blank
              </span>
            </span>
          ) : (
            <button ref={markRef} type="submit" className="btn btn-primary" disabled={!ready || busy}>
              {busy ? 'Marking…' : 'Mark answer'}
            </button>
          )}
          {error && !lineError ? (
            <p role="alert" className="text-sm text-pen">
              {sheetErrorMessage(error)}
            </p>
          ) : null}
        </div>
      </form>
    </li>
  );
}

function Verdict({
  correct,
  points,
  ref,
}: {
  correct: boolean;
  points: number;
  ref?: React.Ref<HTMLSpanElement>;
}) {
  return (
    <span ref={ref} tabIndex={-1} className="flex items-center gap-2 outline-offset-4" aria-live="polite">
      <PenMark
        kind={correct ? 'tick' : 'cross'}
        // The grade is read with its points: the score box in the margin shows them, hidden from
        // screen readers, so the tick says them.
        label={correct ? `Correct, ${points} ${points === 1 ? 'point' : 'points'}` : 'Wrong, 0 points'}
        className="h-11 w-11"
      />
    </span>
  );
}
