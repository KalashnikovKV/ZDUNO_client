import type { FormEvent, ReactNode, Ref } from 'react';
import type { SheetQuestion } from '../api/quizApi';
import { points, questionFormId, questionTitleId } from '../lib/sheet';
import { Mark } from '../ui/Mark';

const HOW_TO: Record<SheetQuestion['type'], string> = {
  single: 'Choose one',
  multiple: 'Choose all that apply',
  text: 'Type the answer',
};

/**
 * One question, filling the screen: the prompt, how to answer it and what it is worth, the
 * answers, and at the bottom what became of the answer with the button that goes on. Every
 * question of the sheet stays mounted, so a choice that is not marked yet is not lost when the
 * person looks at another one; only the current question is shown.
 */
export function QuestionFrame({
  question,
  current,
  onSubmit,
  children,
  footer,
}: {
  question: SheetQuestion;
  current: boolean;
  onSubmit: (event: FormEvent) => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  const titleId = questionTitleId(question.id);
  return (
    <li hidden={!current} className="flex flex-1 flex-col">
      <form
        id={questionFormId(question.id)}
        onSubmit={onSubmit}
        className="flex flex-1 flex-col"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} tabIndex={-1} className="mt-6 text-[2rem] leading-[1.12] font-bold break-words">
          {question.prompt}
        </h2>
        <p className="mt-2 mb-6">
          {HOW_TO[question.type]}, {points(question.points)}
        </p>
        {children}
        <div className="screen-gap" />
        {footer}
      </form>
    </li>
  );
}

/** The answers of a choice question; the server's mark turns the chosen ones green or red. */
export function Choices({
  question,
  name,
  chosen,
  disabled,
  mark,
  onToggle,
}: {
  question: SheetQuestion;
  /** The server's mark of the answer, or null while there is none to show. */
  mark: boolean | null;
  name: string;
  chosen: readonly string[];
  disabled: boolean;
  onToggle: (optionId: string) => void;
}) {
  const kind = mark === null ? undefined : mark ? 'tick' : 'cross';
  return (
    <fieldset className="grid gap-2.5" disabled={disabled}>
      <legend className="sr-only">{HOW_TO[question.type]}</legend>
      {question.options.map((option) => {
        const isChosen = chosen.includes(option.id);
        return (
          <label
            key={option.id}
            className="option"
            data-chosen={isChosen || undefined}
            data-mark={isChosen ? kind : undefined}
          >
            <input
              type={question.type === 'single' ? 'radio' : 'checkbox'}
              name={name}
              value={option.id}
              checked={isChosen}
              onChange={() => onToggle(option.id)}
              className="sr-only"
            />
            <span
              className="option-bubble"
              data-shape={question.type === 'multiple' ? 'square' : undefined}
              aria-hidden="true"
            >
              {!isChosen ? null : kind ? (
                <Mark kind={kind} plain className="h-7 w-7" />
              ) : (
                <span className="option-dot" />
              )}
            </span>
            <span className="option-text">{option.text}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** A typed answer, with the server's refusal under it. */
export function TypedLine({
  id,
  value,
  disabled,
  mark = null,
  error,
  inputRef,
  onChange,
  onBlur,
}: {
  id: string;
  value: string;
  disabled: boolean;
  mark?: boolean | null;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        Your answer
      </label>
      <input
        ref={inputRef}
        id={id}
        className="input answer-line"
        data-mark={mark === null ? undefined : mark ? 'tick' : 'cross'}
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
        <p id={`${id}-error`} role="alert" className="mt-2 font-medium text-wrong">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The server's mark in words, with its points. */
export function Verdict({
  correct,
  worth,
  ref,
}: {
  correct: boolean;
  worth: number;
  ref?: Ref<HTMLSpanElement>;
}) {
  const words = correct ? `Correct, ${points(worth)}` : 'Not correct, 0 points';
  return (
    <span
      ref={ref}
      tabIndex={-1}
      className="flex items-center gap-2.5 text-xl font-semibold"
      aria-live="polite"
    >
      <Mark kind={correct ? 'tick' : 'cross'} label={words} className="h-7 w-7" />
      <span aria-hidden="true">{words}</span>
    </span>
  );
}

/** A question whose time ran out before it was answered. */
export function Blank({ ref }: { ref?: Ref<HTMLSpanElement> }) {
  return (
    <span ref={ref} tabIndex={-1} className="flex items-center gap-2.5 text-xl font-semibold">
      <Mark kind="blank" className="h-7 w-7" />
      No answer
    </span>
  );
}
