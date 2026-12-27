import { createApi, fetchBaseQuery, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import { findAttempt, forgetAttempt, saveAttempt } from '../lib/attempts';
import { errorStatus } from './errors';
import type { Attempt, AttemptBody, Feedback, Marks, QuizCover, SheetQuestion } from './types';

const FEEDBACK: readonly Feedback[] = ['instant', 'on_hand_in', 'after_close'];
const MARKS: readonly Marks[] = ['shown', 'score_only', 'hidden'];

/** The quiz's feedback; missing (an older server) is the instant marking it always had. */
export const feedbackOf = (value: unknown): Feedback =>
  FEEDBACK.includes(value as Feedback) ? (value as Feedback) : value === undefined ? 'instant' : 'on_hand_in';

/**
 * What the server shows; missing (an older server) is everything. A value this app does not know
 * shows no marks: the sheet then shows only what the person chose.
 */
const marksOf = (value: unknown): Marks =>
  MARKS.includes(value as Marks) ? (value as Marks) : value === undefined ? 'shown' : 'hidden';

const received = (attempt: AttemptBody): Attempt => ({
  ...attempt,
  feedback: feedbackOf(attempt.feedback),
  marks: marksOf(attempt.marks),
  participantId: attempt.participantId ?? null,
  receivedAt: Date.now(),
});

interface AnswerResult {
  questionId: string;
  correct: boolean;
  pointsAwarded: number;
  score: number;
}

/** In the modes that save as you go: the answer is kept, its mark is not told until later. */
interface SaveResult {
  questionId: string;
  saved: true;
}

interface StartRequest {
  code: string;
  name: string;
  /** Sent only when the quiz asks for an ID; the server refuses one it did not ask for. */
  participantId?: string;
}

interface AnswerRequest {
  attemptId: string;
  questionId: string;
  response: string[];
}

const tokenHeader = (attemptId: string) => ({ 'X-Attempt-Token': findAttempt(attemptId)?.token ?? '' });

const postAnswer = ({ attemptId, questionId, response }: AnswerRequest) => ({
  url: `attempts/${attemptId}/answers`,
  method: 'POST',
  body: { questionId, response },
  headers: tokenHeader(attemptId),
});

export const quizApi = createApi({
  reducerPath: 'quizApi',
  // Absolute URL of the same origin: works in browsers and in tests alike.
  baseQuery: fetchBaseQuery({ baseUrl: new URL('/api/public/', window.location.origin).toString() }),
  tagTypes: ['Attempt'],
  endpoints: (build) => ({
    getQuiz: build.query<QuizCover, string>({
      query: (code) => `quizzes/${encodeURIComponent(code)}`,
    }),

    startAttempt: build.mutation<{ token: string; attempt: Attempt }, StartRequest>({
      query: ({ code, name, participantId }) => ({
        url: `quizzes/${encodeURIComponent(code)}/attempts`,
        method: 'POST',
        body: participantId === undefined ? { name } : { name, participantId },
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

    answer: build.mutation<AnswerResult, AnswerRequest>({
      query: postAnswer,
      async onQueryStarted({ attemptId, questionId, response }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(putAnswer(attemptId, questionId, { response, correct: data.correct }, data.score));
        } catch {
          // The component shows the error; the sheet is re-read below.
        }
      },
      invalidatesTags: (_result, error, { attemptId }) => rereadAfter(error, attemptId),
    }),

    /**
     * Saves a choice in the modes that save as you go (on_hand_in, after_close): it replaces the
     * earlier one until the sheet is handed in. The reply carries no mark.
     */
    saveAnswer: build.mutation<SaveResult, AnswerRequest>({
      query: postAnswer,
      async onQueryStarted({ attemptId, questionId, response }, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(putAnswer(attemptId, questionId, { response, correct: null }));
        } catch {
          // The sheet's saver shows the error.
        }
      },
      invalidatesTags: (_result, error, { attemptId }) => rereadAfter(error, attemptId),
    }),

    /** Clears a saved answer while the sheet is open (modes that save as you go). */
    clearAnswer: build.mutation<void, { attemptId: string; questionId: string }>({
      query: ({ attemptId, questionId }) => ({
        url: `attempts/${attemptId}/answers/${encodeURIComponent(questionId)}`,
        method: 'DELETE',
        headers: tokenHeader(attemptId),
      }),
      async onQueryStarted({ attemptId, questionId }, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(putAnswer(attemptId, questionId, null));
        } catch {
          // The sheet's saver shows the error.
        }
      },
      invalidatesTags: (_result, error, { attemptId }) => rereadAfter(error, attemptId),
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

/** Puts an answer the server has just taken (null: cleared) on the sheet, without re-reading it. */
const putAnswer = (attemptId: string, questionId: string, answer: SheetQuestion['answer'], score?: number) =>
  quizApi.util.updateQueryData('getAttempt', attemptId, (draft) => {
    if (score !== undefined) draft.score = score;
    const question = draft.questions.find((q) => q.id === questionId);
    if (question) question.answer = answer;
  });

/**
 * After an answer request: time up, closed quiz, an answer from another tab, or one recorded whose
 * reply was lost (409 already_answered) re-read the sheet from the server. Not after a lost
 * connection (re-reading would fail too and hide the sheet), a refused answer (400: nothing changed
 * on the server) or a 429 (a re-read would spend the same budget and be refused as well).
 */
function rereadAfter(error: FetchBaseQueryError | undefined, attemptId: string) {
  const status = errorStatus(error);
  return status !== undefined && status !== 400 && status !== 429
    ? [{ type: 'Attempt' as const, id: attemptId }]
    : [];
}

export const {
  useGetQuizQuery,
  useStartAttemptMutation,
  useGetAttemptQuery,
  useAnswerMutation,
  useFinishMutation,
  useDeleteAttemptMutation,
} = quizApi;

/** One mutation state per question, shared by its row and by the hand-in that marks it too. */
export const answerKey = (attemptId: string, questionId: string) => `answer:${attemptId}:${questionId}`;

/** One saving request state per question in the modes that save as you go. */
export const saveKey = (attemptId: string, questionId: string) => `save:${attemptId}:${questionId}`;
