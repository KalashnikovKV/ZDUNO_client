import type { Attempt, Feedback, SheetQuestion } from '../api/types';

/** The ids of a question's form and heading, so the sheet can move focus to a question it shows. */
export const questionFormId = (questionId: string) => `question-${questionId}`;
export const questionTitleId = (questionId: string) => `question-${questionId}-title`;

/** "1 point", "3 points". */
export const points = (count: number) => `${count} ${count === 1 ? 'point' : 'points'}`;

/**
 * The server's mark of an answer, only while the server shows marks on this sheet (`marks:
 * 'shown'`); null otherwise. The server sends no mark then anyway; this keeps it so.
 */
export const markOf = (question: SheetQuestion, marksShown: boolean) =>
  marksShown ? (question.answer?.correct ?? null) : null;

/** What the person answered, in their own words: the chosen options, or the typed line. */
export function ownAnswer(question: SheetQuestion): string {
  const response = question.answer?.response ?? [];
  if (question.type === 'text') return response[0] ?? '';
  return question.options
    .filter((option) => response.includes(option.id))
    .map((option) => option.text)
    .join(', ');
}

/** Not passed, and the quiz still takes new sheets: the person may try once more. */
export const canStartAgain = (attempt: Attempt) => attempt.passed === false && !attempt.quiz.closed;

/** Instant feedback marks each answer for good; the other modes save answers as they are chosen. */
export const savesAsYouGo = (feedback: Feedback) => feedback !== 'instant';

/** The choice after a click on an option: the only one, or one more or less of several. */
export function toggleOption(question: SheetQuestion, chosen: readonly string[], optionId: string): string[] {
  if (question.type === 'single') return [optionId];
  return chosen.includes(optionId) ? chosen.filter((id) => id !== optionId) : [...chosen, optionId];
}
