import { useEffect, useState, type RefObject } from 'react';
import type { Attempt } from '../api/quizApi';
import { questionFormId, questionTitleId } from './sheet';

function focusMarkButton(questionId: string) {
  const form = document.getElementById(questionFormId(questionId));
  form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
}

/**
 * A refused answer is fixed in its field: the typed line, or the Mark answer button of a choice
 * (the chosen option where answers are saved as you go: there is no button).
 */
function focusRefused(questionId: string) {
  const form = document.getElementById(questionFormId(questionId));
  const line = form?.querySelector<HTMLInputElement>('input:not([type="radio"]):not([type="checkbox"])');
  const option = form?.querySelector<HTMLInputElement>('input:checked') ?? form?.querySelector('input');
  const target = line ?? (form?.querySelector('button[type="submit"]') ? undefined : option);
  if (!target) return focusMarkButton(questionId);
  target.focus();
}

type Place = 'title' | 'mark' | 'field';

/** Shows a question and moves focus to a place in it. */
export type GoTo = (questionId: string, on?: Place) => void;

/** Where focus goes next: a question (shown first), or the hand-in button. */
type Refocus = { questionId: string; on: Place } | { handIn: true };

/** The question on screen, and moving between questions with focus, so a screen reader follows. */
export function useQuestionFocus(attempt: Attempt, handInRef: RefObject<HTMLButtonElement | null>) {
  // A sheet opened again goes on at the first question without an answer.
  const [current, setCurrent] = useState(() =>
    Math.max(
      0,
      attempt.questions.findIndex((question) => !question.answer),
    ),
  );
  // A new object each time, so the same place takes focus again after a second stop.
  const [refocus, setRefocus] = useState<Refocus | null>(null);

  useEffect(() => {
    if (!refocus) return;
    if ('handIn' in refocus) handInRef.current?.focus();
    else if (refocus.on === 'mark') focusMarkButton(refocus.questionId);
    else if (refocus.on === 'field') focusRefused(refocus.questionId);
    else document.getElementById(questionTitleId(refocus.questionId))?.focus();
  }, [refocus, handInRef]);

  const goTo: GoTo = (questionId, on = 'title') => {
    setCurrent(attempt.questions.findIndex((question) => question.id === questionId));
    setRefocus({ questionId, on });
  };
  return { current, goTo, focusHandIn: () => setRefocus({ handIn: true }) };
}
