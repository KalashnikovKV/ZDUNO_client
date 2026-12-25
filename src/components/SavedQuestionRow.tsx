import { useId, useRef, useState, useSyncExternalStore } from 'react';
import type { SheetQuestion } from '../api/quizApi';
import { TYPING_PAUSE_MS, type AnswerSaver, type SaveStatus } from '../lib/autosave';
import { markOf } from '../lib/sheet';
import { Blank, Choices, QuestionFrame, TypedLine, Verdict } from './QuestionParts';

interface SavedQuestionRowProps {
  number: number;
  question: SheetQuestion;
  /** Handed in, or time is up: nothing can be changed. */
  locked: boolean;
  /** Handed in: the row shows what the server holds, and its mark if the server shows it. */
  finished: boolean;
  /** The server shows marks on this sheet: a blank is crossed out in red pen. */
  penMarks: boolean;
  saver: AnswerSaver;
}

/**
 * One question of a sheet that is marked later (feedback on_hand_in or after_close). There is no
 * Mark answer: a choice is saved by itself (a typed answer after a short pause or when the line is
 * left), and can be changed or cleared until the sheet is handed in. A quiet line says whether the
 * server has it.
 */
export function SavedQuestionRow({
  number,
  question,
  locked,
  finished,
  penMarks,
  saver,
}: SavedQuestionRowProps) {
  const uid = useId();
  useSyncExternalStore(saver.subscribe, saver.getVersion);
  const status = saver.status(question.id);
  // The line shows what is typed, spaces and all; the saver keeps it trimmed.
  const [typed, setTyped] = useState<string | null>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const chosen = finished ? (question.answer?.response ?? []) : saver.chosen(question.id);
  const lineValue = finished ? (chosen[0] ?? '') : (typed ?? chosen[0] ?? '');
  const promptId = `${uid}-prompt`;
  const correct = markOf(question, penMarks);
  const refusal = status.kind === 'refused' && !finished ? status.message : undefined;
  const lineError = question.type === 'text' ? refusal : undefined;

  function toggle(optionId: string) {
    const current = saver.chosen(question.id);
    const next =
      question.type === 'single'
        ? [optionId]
        : current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId];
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
      penMarks={penMarks}
      number={number}
      filled={finished || question.answer !== null}
      promptId={promptId}
      onSubmit={(event) => {
        // Enter in the line saves it now.
        event.preventDefault();
        saver.flush(question.id);
      }}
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
            penMarks={penMarks}
            name={`${uid}-choice`}
            chosen={chosen}
            disabled={locked}
            onToggle={toggle}
          />
        )}
      </div>

      {/* Handed in with an answer whose mark is not shown: the chosen bubbles say it all. */}
      {finished && question.answer && correct === null ? null : (
        <div className="mt-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
          {finished ? (
            correct === null ? (
              <Blank pen={penMarks} />
            ) : (
              <Verdict correct={correct} points={question.points} />
            )
          ) : locked && chosen.length === 0 && status.kind !== 'saving' ? (
            <Blank pen={penMarks} />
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
                <button type="button" className="btn btn-quiet -mx-2" onClick={clear}>
                  Clear answer
                </button>
              ) : null}
            </>
          )}
        </div>
      )}
    </QuestionFrame>
  );
}

/**
 * Saving…, Saved or Cleared in print; Not saved with the reason and Try again. The quiet states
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
        className={`condensed text-sm font-semibold outline-offset-4 ${failed ? 'text-pen' : 'text-graphite-soft'}`}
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
        <p role="alert" className="min-w-0 basis-full text-sm text-pen sm:basis-auto">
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
