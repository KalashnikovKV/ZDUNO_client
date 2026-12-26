import { useId, useRef, useState, useSyncExternalStore } from 'react';
import type { SheetQuestion } from '../api/quizApi';
import { TYPING_PAUSE_MS, type AnswerSaver, type SaveStatus } from '../lib/autosave';
import { Blank, Choices, QuestionFrame, TypedLine } from './QuestionParts';

interface SavedQuestionRowProps {
  question: SheetQuestion;
  /** This question is the one on screen. */
  current: boolean;
  /** Time is up: nothing can be changed. */
  locked: boolean;
  /** Goes on to the next question; undefined on the last one. */
  next?: () => void;
  saver: AnswerSaver;
}

/**
 * One question of a sheet that is marked later (feedback on_hand_in or after_close). There is no
 * Mark answer: a choice is saved by itself (a typed answer after a short pause or when the line is
 * left), and can be changed or cleared until the sheet is handed in. A quiet line says whether the
 * server has it.
 */
export function SavedQuestionRow({ question, current, locked, next, saver }: SavedQuestionRowProps) {
  const uid = useId();
  useSyncExternalStore(saver.subscribe, saver.getVersion);
  const status = saver.status(question.id);
  // The line shows what is typed, spaces and all; the saver keeps it trimmed.
  const [typed, setTyped] = useState<string | null>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const chosen = saver.chosen(question.id);
  const lineValue = typed ?? chosen[0] ?? '';
  const refusal = status.kind === 'refused' ? status.message : undefined;
  const lineError = question.type === 'text' ? refusal : undefined;

  function toggle(optionId: string) {
    const picked = saver.chosen(question.id);
    const next =
      question.type === 'single'
        ? [optionId]
        : picked.includes(optionId)
          ? picked.filter((id) => id !== optionId)
          : [...picked, optionId];
    saver.choose(question.id, next);
  }

  function clear() {
    saver.choose(question.id, []);
    // The button goes with the choice: focus stays in the question, on its first option.
    formRef.current?.querySelector<HTMLInputElement>('input')?.focus();
  }

  return (
    <QuestionFrame
      question={question}
      current={current}
      onSubmit={(event) => {
        // Enter in the line saves it now.
        event.preventDefault();
        saver.flush(question.id);
      }}
      footer={
        <>
          <div className="mb-3 flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2">
            {locked && chosen.length === 0 && status.kind !== 'saving' ? (
              <Blank />
            ) : (
              <>
                <SaveLine
                  ref={statusRef}
                  status={status}
                  hasAnswer={chosen.length > 0}
                  // A refused typed answer says why under the line; here only that it is not saved.
                  quiet={Boolean(lineError)}
                  onRetry={() => {
                    statusRef.current?.focus();
                    void saver.retry();
                  }}
                />
                {question.type !== 'text' && chosen.length > 0 && !locked ? (
                  <button type="button" className="btn btn-quiet -mr-3 ml-auto" onClick={clear}>
                    Clear answer
                  </button>
                ) : null}
              </>
            )}
          </div>
          {next && !locked ? (
            <button
              type="button"
              className={`btn btn-big ${chosen.length > 0 ? 'btn-primary' : 'btn-secondary'}`}
              onClick={next}
            >
              Next question
            </button>
          ) : null}
        </>
      }
    >
      <div ref={formRef}>
        {question.type === 'text' ? (
          <TypedLine
            id={`${uid}-text`}
            value={lineValue}
            disabled={locked}
            error={lineError}
            onChange={(value) => {
              setTyped(value);
              const trimmed = value.trim();
              saver.choose(question.id, trimmed ? [trimmed] : [], TYPING_PAUSE_MS);
            }}
            onBlur={() => saver.flush(question.id)}
          />
        ) : (
          <Choices
            question={question}
            mark={null}
            name={`${uid}-choice`}
            chosen={chosen}
            disabled={locked}
            onToggle={toggle}
          />
        )}
      </div>
    </QuestionFrame>
  );
}

/**
 * Saving…, Saved or Cleared; Not saved with the reason and Try again. The quiet states
 * are read out politely; a failure is an alert.
 */
function SaveLine({
  status,
  hasAnswer,
  quiet,
  onRetry,
  ref,
}: {
  status: SaveStatus;
  hasAnswer: boolean;
  quiet: boolean;
  onRetry: () => void;
  ref?: React.Ref<HTMLSpanElement>;
}) {
  const failed = status.kind === 'failed' || status.kind === 'refused' || status.kind === 'stopped';
  return (
    <>
      <span
        ref={ref}
        tabIndex={-1}
        aria-live="polite"
        className={`font-semibold ${failed ? 'text-wrong' : 'text-ink-soft'}`}
      >
        {status.kind === 'saving'
          ? 'Saving…'
          : status.kind === 'saved'
            ? hasAnswer
              ? 'Saved'
              : 'Cleared'
            : failed
              ? 'Not saved'
              : ''}
      </span>
      {failed && !quiet ? (
        <p role="alert" className="min-w-0 basis-full font-medium text-wrong">
          {status.message}
          {status.kind === 'failed'
            ? status.failure === 'limit'
              ? ' Your choice is kept and saved after the wait.'
              : ' Your choice is kept.'
            : ''}
        </p>
      ) : null}
      {status.kind === 'failed' ? (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </>
  );
}
