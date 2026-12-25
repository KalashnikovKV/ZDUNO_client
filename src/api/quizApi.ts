import { createApi, fetchBaseQuery, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import type { SerializedError } from '@reduxjs/toolkit';
import { findAttempt, saveAttempt } from '../lib/attempts';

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
      // Time up, closed quiz or an answer from another tab: re-read the sheet from the server.
      // A lost connection is not one of them: re-reading would fail too and hide the sheet.
      invalidatesTags: (_result, error, { attemptId }) =>
        error && 'status' in error && typeof error.status === 'number'
          ? [{ type: 'Attempt', id: attemptId }]
          : [],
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
  }),
});

export const {
  useGetQuizQuery,
  useStartAttemptMutation,
  useGetAttemptQuery,
  useAnswerMutation,
  useFinishMutation,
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

/** The server's own message, or a plain explanation of a network failure. */
export function errorMessage(error: FetchBaseQueryError | SerializedError | undefined): string {
  if (!error) return '';
  if ('status' in error) {
    const message = (error.data as ApiErrorBody | undefined)?.error?.message;
    if (message) return message;
    if (error.status === 'FETCH_ERROR') return 'No connection to ZDUNO. Check the internet and try again.';
    if (error.status === 429) return 'Too many tries in a row. Wait a minute and try again.';
  }
  return 'Something went wrong. Try again.';
}
