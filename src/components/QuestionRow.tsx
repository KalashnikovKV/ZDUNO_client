import { useEffect, useId, useRef, useState } from 'react';
import {
  alreadyMarked,
  answerKey,
  errorStatus,
  sheetErrorMessage,
  useAnswerMutation,
  type SheetQuestion,
} from '../api/quizApi';
import { markOf } from '../lib/sheet';
import { Blank, Choices, QuestionFrame, TypedLine, Verdict } from './QuestionParts';

interface QuestionRowProps {
  attemptId: string;
  number: number;
  question: SheetQuestion;
  /** The sheet is handed in or time is up. */
  locked: boolean;
  /** The server shows marks on this sheet: a blank is crossed out in red pen. */
  penMarks: boolean;
  /**
   * Called when a choice is made or cleared but not yet marked (null), so the sheet can warn about
   * it and mark it on hand-in.
   */
  onDraft?: (questionId: string, response: string[] | null) => void;
}

/**
 * One question of a sheet with instant feedback: choose, press Mark answer, and the server's mark
 * is written in red pen at once. A marked answer is final.
 */
export function QuestionRow({ attemptId, number, question, locked, penMarks, onDraft }: QuestionRowProps) {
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
      ? (verdictRef.current ?? blankRef.current)
      : lineError && !locked
        ? lineRef.current
        : (markRef.current ?? blankRef.current)
    )?.focus();
  }, [answered, busy, error, lineError, locked]);
  const chosen = question.answer?.response ?? (question.type === 'text' ? [typed] : selected);
  const ready = question.type === 'text' ? typed.trim().length > 0 : selected.length > 0;
  const promptId = `${uid}-prompt`;
  const correct = markOf(question, penMarks);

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
    <QuestionFrame
      question={question}
      penMarks={penMarks}
      number={number}
      filled={answered}
      promptId={promptId}
      onSubmit={submit}
    >
      {question.type === 'text' ? (
        <TypedLine
          id={`${uid}-text`}
          inputRef={lineRef}
          value={chosen[0] ?? ''}
          disabled={disabled}
          error={lineError}
          onChange={(value) => {
            reset();
            setTyped(value);
            const trimmed = value.trim();
            onDraft?.(question.id, trimmed ? [trimmed] : null);
          }}
        />
      ) : (
        <Choices
          question={question}
          penMarks={penMarks}
          name={`${uid}-choice`}
          chosen={chosen}
          disabled={disabled}
          onToggle={toggle}
        />
      )}

      <div className="mt-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
        {question.answer ? (
          correct === null ? null : (
            <Verdict ref={verdictRef} correct={correct} points={question.points} />
          )
        ) : locked ? (
          <Blank ref={blankRef} pen={penMarks} />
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
    </QuestionFrame>
  );
}
