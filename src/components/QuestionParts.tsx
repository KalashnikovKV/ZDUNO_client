import type { FormEvent, ReactNode, Ref } from 'react';
import type { SheetQuestion } from '../api/quizApi';
import { markOf, questionFormId } from '../lib/sheet';
import { PenMark } from '../ui/PenMark';

const LETTERS = 'ABCDEFGHIJ';

const HOW_TO: Record<SheetQuestion['type'], string> = {
  single: 'Choose one',
  multiple: 'Choose all that apply',
  text: 'Type the answer',
};

/**
 * One row of the answer sheet: the timing mark on the edge, the number with its score box in the
 * margin, and the question's form. The score box is written in red pen only when the server shows
 * the mark.
 */
export function QuestionFrame({
  question,
  number,
  filled,
  penMarks,
  promptId,
  onSubmit,
  children,
}: {
  question: SheetQuestion;
  number: number;
  /** The server shows marks on this sheet. */
  penMarks: boolean;
  /** Graphite once the answer is with the server or the sheet is handed in. */
  filled: boolean;
  promptId: string;
  onSubmit: (event: FormEvent) => void;
  children: ReactNode;
}) {
  const mark = markOf(question, penMarks);
  return (
    <li className="relative grid grid-cols-[3.25rem_1fr] border-t border-form-line sm:grid-cols-[4rem_1fr]">
      <span className="timing-mark timing-mark--edge" data-filled={filled || undefined} aria-hidden="true" />
      <div className="flex flex-col items-center gap-3 pt-5">
        <span className="condensed tabular text-[1.75rem] leading-none font-bold text-form">{number}</span>
        <span className="score-box" aria-hidden="true">
          {mark === null ? null : <span className="pen text-[1.75rem]">{mark ? question.points : 0}</span>}
        </span>
        <span className="label text-xs">/ {question.points}</span>
      </div>

      <form
        id={questionFormId(question.id)}
        onSubmit={onSubmit}
        className="min-w-0 scroll-mt-20 py-6 pr-5 sm:pr-10"
        aria-labelledby={promptId}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id={promptId} className="max-w-[60ch] text-[1.1875rem] sm:text-xl">
            {question.prompt}
          </h2>
          <p className="label">{HOW_TO[question.type]}</p>
        </div>
        {children}
      </form>
    </li>
  );
}

/** The bubbles of a choice question; a tick or a cross in red pen on the chosen ones once marked. */
export function Choices({
  question,
  name,
  chosen,
  disabled,
  penMarks,
  onToggle,
}: {
  question: SheetQuestion;
  penMarks: boolean;
  name: string;
  chosen: readonly string[];
  disabled: boolean;
  onToggle: (optionId: string) => void;
}) {
  const mark = markOf(question, penMarks);
  return (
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
              name={name}
              value={option.id}
              checked={isChosen}
              onChange={() => onToggle(option.id)}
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
              {mark !== null && isChosen ? (
                <PenMark kind={mark ? 'tick' : 'cross'} className="pen-on-bubble" />
              ) : null}
            </span>
            <span className="min-w-0">{option.text}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** The ruled line of a typed answer, with the server's refusal under it. */
export function TypedLine({
  id,
  value,
  disabled,
  error,
  inputRef,
  onChange,
  onBlur,
}: {
  id: string;
  value: string;
  disabled: boolean;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  return (
    <div className="mt-4 max-w-md">
      <label htmlFor={id} className="sr-only">
        Your answer
      </label>
      <input
        ref={inputRef}
        id={id}
        className="input input-line"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        disabled={disabled}
        maxLength={200}
        autoComplete="off"
        placeholder="Your answer"
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-pen">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The server's mark, read out with its points: the score box beside it is hidden from screen readers. */
export function Verdict({
  correct,
  points,
  ref,
}: {
  correct: boolean;
  points: number;
  ref?: Ref<HTMLSpanElement>;
}) {
  return (
    <span ref={ref} tabIndex={-1} className="flex items-center gap-2 outline-offset-4" aria-live="polite">
      <PenMark
        kind={correct ? 'tick' : 'cross'}
        label={correct ? `Correct, ${points} ${points === 1 ? 'point' : 'points'}` : 'Wrong, 0 points'}
        className="h-11 w-11"
      />
    </span>
  );
}

/**
 * A question left without an answer when the sheet closed. With the marks shown, the checker
 * crosses it out in red pen; while they are not, it is only said in print.
 */
export function Blank({ pen, ref }: { pen: boolean; ref?: Ref<HTMLSpanElement> }) {
  if (!pen) {
    return (
      <span ref={ref} tabIndex={-1} className="text-sm text-graphite-soft outline-offset-4">
        No answer
      </span>
    );
  }
  return (
    <span ref={ref} tabIndex={-1} className="flex items-center gap-2 outline-offset-4">
      <PenMark kind="cross" label="No answer" className="h-10 w-10" />
      <span className="pen text-[2.25rem]" aria-hidden="true">
        blank
      </span>
    </span>
  );
}
