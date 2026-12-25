import type { SheetQuestion } from '../api/quizApi';

/** The id of a question's form on the answer sheet, for "Show the first unmarked answer" in the footer. */
export const questionFormId = (questionId: string) => `question-${questionId}`;

/**
 * The server's mark of an answer, only while the server shows marks on this sheet (`marks:
 * 'shown'`); null otherwise. The server sends no mark then anyway; this keeps it so.
 */
export const markOf = (question: SheetQuestion, penMarks: boolean) =>
  penMarks ? (question.answer?.correct ?? null) : null;
