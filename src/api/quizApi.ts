import { createApi, fetchBaseQuery, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import type { SerializedError } from '@reduxjs/toolkit';
import { findAttempt, forgetAttempt, saveAttempt } from '../lib/attempts';

export type QuestionType = 'single' | 'multiple' | 'text';

/**
 * The ink the company prints its sheets in (DESIGN.md, «Темы компаний»). Older servers do not
 * send it: a missing or unknown value means the default form green.
 */
export type Theme = 'form' | 'ink' | 'plum' | 'slate' | 'teal';

export interface QuizCover {
  code: string;
  title: string;
  description: string;
  companyName: string;
  questionCount: number;
  maxScore: number;
  timeLimitSeconds: number;
  /** Share of points needed to pass, or null when the quiz is not pass/fail. */
  passPercent: number | null;
  theme?: Theme;
}

export interface SheetQuestion {
  id: string;
  position: number;
  type: QuestionType;
  prompt: string;
  points: number;
  options: { id: string; text: string }[];
  answer: { response: string[]; correct: boolean } | null;
}

/** An attempt as the server sends it. */
export type EndedBy = 'handed_in' | 'time_up' | 'closed';

export interface AttemptBody {
  id: string;
  participantName: string;
  quiz: { title: string; companyName: string; code: string | null; theme?: Theme };
  startedAt: string;
  deadlineAt: string;
  serverTime: string;
  finished: boolean;
  finishedAt: string | null;
  /** Why the sheet ended, as the server recorded it; null while it is open. */
  endedBy: EndedBy | null;
  score: number;
  maxScore: number;
  passPercent: number | null;
  /** Decided by the server when the sheet is handed in; null before that or without a pass mark. */
  passed: boolean | null;
  questions: SheetQuestion[];
}

/** An attempt with the moment this device received it, for the timer (see useSecondsLeft). */
export type Attempt = AttemptBody & { receivedAt: number };

const received = (attempt: AttemptBody): Attempt => ({ ...attempt, receivedAt: Date.now() });

export interface AnswerResult {
  questionId: string;
  correct: boolean;
  pointsAwarded: number;
  score: number;
}

const tokenHeader = (attemptId: string) => ({ 'X-Attempt-Token': findAttempt(attemptId)?.token ?? '' });

export const quizApi = createApi({
  reducerPath: 'quizApi',
  // Absolute URL of the same origin: works in browsers and in tests alike.
  baseQuery: fetchBaseQuery({ baseUrl: new URL('/api/public/', window.location.origin).toString() }),
  tagTypes: ['Attempt'],
  endpoints: (build) => ({
    getQuiz: build.query<QuizCover, string>({
      query: (code) => `quizzes/${encodeURIComponent(code)}`,
    }),

    startAttempt: build.mutation<{ token: string; attempt: Attempt }, { code: string; name: string }>({
      query: ({ code, name }) => ({
        url: `quizzes/${encodeURIComponent(code)}/attempts`,
        method: 'POST',
        body: { name },
      }),
      transformResponse: (response: { token: string; attempt: AttemptBody }) => ({
        token: response.token,
        attempt: received(response.attempt),
      }),
      async onQueryStarted({ code, name }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          saveAttempt({ attemptId: data.attempt.id, token: data.token, code, name });
          await dispatch(quizApi.util.upsertQueryData('getAttempt', data.attempt.id, data.attempt));
        } catch {
          // The component shows the error.
        }
      },
    }),

    getAttempt: build.query<Attempt, string>({
      query: (attemptId) => ({ url: `attempts/${attemptId}`, headers: tokenHeader(attemptId) }),
      transformResponse: received,
      providesTags: (_result, _error, attemptId) => [{ type: 'Attempt', id: attemptId }],
    }),

    answer: build.mutation<AnswerResult, { attemptId: string; questionId: string; response: string[] }>({
      query: ({ attemptId, questionId, response }) => ({
        url: `attempts/${attemptId}/answers`,
        method: 'POST',
        body: { questionId, response },
        headers: tokenHeader(attemptId),
      }),
      async onQueryStarted({ attemptId, questionId, response }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            quizApi.util.updateQueryData('getAttempt', attemptId, (draft) => {
              draft.score = data.score;
              const question = draft.questions.find((q) => q.id === questionId);
              if (question) question.answer = { response, correct: data.correct };
            }),
          );
        } catch {
          // The component shows the error; the sheet is re-read below.
        }
      },
      // Time up, closed quiz, an answer from another tab, or one recorded whose reply was lost
      // (409 already_answered): re-read the sheet from the server. Not after a lost connection
      // (re-reading would fail too and hide the sheet), a refused answer (400: nothing changed on
      // the server) or a 429 (a re-read would spend the same budget and be refused as well).
      invalidatesTags: (_result, error, { attemptId }) => {
        const status = errorStatus(error);
        return status !== undefined && status !== 400 && status !== 429
          ? [{ type: 'Attempt', id: attemptId }]
          : [];
      },
    }),

    finish: build.mutation<Attempt, string>({
      query: (attemptId) => ({
        url: `attempts/${attemptId}/finish`,
        method: 'POST',
        body: {},
        headers: tokenHeader(attemptId),
      }),
      transformResponse: received,
      async onQueryStarted(attemptId, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          await dispatch(quizApi.util.upsertQueryData('getAttempt', attemptId, data));
        } catch {
          // The component shows the error.
        }
      },
    }),

    /**
     * The participant erases their own sheet: its answers go with it, and the organizer no longer
     * sees it. 404 means the server has no such sheet for this token (deleted before, or removed by
     * the organizer): either way it is gone, so this device forgets it too.
     */
    deleteAttempt: build.mutation<void, string>({
      query: (attemptId) => ({
        url: `attempts/${attemptId}`,
        method: 'DELETE',
        headers: tokenHeader(attemptId),
      }),
      async onQueryStarted(attemptId, { queryFulfilled }) {
        try {
          await queryFulfilled;
          forgetAttempt(attemptId);
        } catch (failure) {
          const { error } = failure as { error?: FetchBaseQueryError };
          if (errorStatus(error) === 404) forgetAttempt(attemptId);
        }
      },
    }),
  }),
});

export const {
  useGetQuizQuery,
  useStartAttemptMutation,
  useGetAttemptQuery,
  useAnswerMutation,
  useFinishMutation,
  useDeleteAttemptMutation,
} = quizApi;

export interface ApiErrorBody {
  error?: { code?: string; message?: string; details?: { path: string; message: string }[] };
}

export function errorCode(error: FetchBaseQueryError | SerializedError | undefined): string | undefined {
  if (!error || !('status' in error)) return undefined;
  return (error.data as ApiErrorBody | undefined)?.error?.code;
}

export function errorStatus(error: FetchBaseQueryError | SerializedError | undefined): number | undefined {
  return error && 'status' in error && typeof error.status === 'number' ? error.status : undefined;
}

/**
 * The server's own message, or a plain explanation of a network failure. A 429 keeps the server's
 * words too: they say which limit was hit and how long to wait ("Wait 12 s and try again.").
 */
export function errorMessage(error: FetchBaseQueryError | SerializedError | undefined): string {
  if (!error) return '';
  if ('status' in error) {
    const message = (error.data as ApiErrorBody | undefined)?.error?.message;
    if (message) return message;
    if (error.status === 429) return 'Too many tries in a row. Wait a minute and try again.';
    if (error.status === 'FETCH_ERROR') return 'No connection to ZDUNO. Check the internet and try again.';
  }
  return 'Something went wrong. Try again.';
}

/** The server's word on one field of a refused form (400 validation_error), such as the name. */
export function fieldError(
  error: FetchBaseQueryError | SerializedError | undefined,
  path: string,
): string | undefined {
  if (errorStatus(error) !== 400 || !error || !('status' in error)) return undefined;
  return (error.data as ApiErrorBody | undefined)?.error?.details?.find((detail) => detail.path === path)
    ?.message;
}

/** A request that failed on the way, not one the server answered: worth trying again later. */
export const lostConnection = (error: FetchBaseQueryError | SerializedError | undefined) =>
  Boolean(error && 'status' in error && (error.status === 'FETCH_ERROR' || error.status === 'TIMEOUT_ERROR'));

/** Like errorMessage, for requests about one answer sheet: the participant knows it as a sheet. */
export function sheetErrorMessage(error: FetchBaseQueryError | SerializedError | undefined): string {
  const status = errorStatus(error);
  if (status === 404)
    return 'This sheet is no longer available. Enter the quiz code again to start a new sheet.';
  if (status === 410) return 'The organizer closed this quiz. The sheet takes no more answers.';
  if (errorCode(error) === 'attempt_finished') return 'This sheet is already handed in.';
  return errorMessage(error);
}

/**
 * The answer was recorded, but its reply was lost: marking again is refused as already answered.
 * That is a marked answer, not an error; the sheet is re-read to show it.
 */
export const alreadyMarked = (error: FetchBaseQueryError | SerializedError | undefined) =>
  errorStatus(error) === 409 && errorCode(error) === 'already_answered';

/** One mutation state per question, shared by its row and by the hand-in that marks it too. */
export const answerKey = (attemptId: string, questionId: string) => `answer:${attemptId}:${questionId}`;
