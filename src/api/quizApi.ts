import { createApi, fetchBaseQuery, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import type { SerializedError } from '@reduxjs/toolkit';
import { findAttempt, forgetAttempt, saveAttempt } from '../lib/attempts';
import type { SaveOutcome } from '../lib/autosave';

export type QuestionType = 'single' | 'multiple' | 'text';

/**
 * The ink the company prints its sheets in (DESIGN.md, «Темы компаний»). Older servers do not
 * send it: a missing or unknown value means the default yellow.
 */
export type Theme = 'form' | 'ink' | 'plum' | 'slate' | 'teal';

/**
 * When the participant sees marks, as the organizer set it for the quiz: at once for each answer,
 * the score at hand-in, or everything after the quiz closes. An older server does not send it: that
 * is the instant feedback it always had.
 */
export type Feedback = 'instant' | 'on_hand_in' | 'after_close';

/**
 * What the server shows of this sheet's grading right now. Decided by the server alone, from the
 * quiz's feedback, the sheet and the quiz state: the client never works it out.
 * - shown: every mark, the score and the verdict;
 * - score_only: the score and the verdict, not which answers were right;
 * - hidden: no marks at all, only what the person chose.
 */
export type Marks = 'shown' | 'score_only' | 'hidden';

interface QuizCover {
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
  feedback?: Feedback;
  /** The organizer asks for an ID next to the name, under this label ("Employee number"); null: not asked. */
  participantIdLabel?: string | null;
}

export interface SheetQuestion {
  id: string;
  position: number;
  type: QuestionType;
  prompt: string;
  points: number;
  options: { id: string; text: string }[];
  /** What the person chose, always; `correct` only while the marks are shown, null otherwise. */
  answer: { response: string[]; correct: boolean | null } | null;
}

/** An attempt as the server sends it. */
export type EndedBy = 'handed_in' | 'time_up' | 'closed';

export interface AttemptBody {
  id: string;
  participantName: string;
  /** The ID the person gave on the cover, when the quiz asks for one. */
  participantId?: string | null;
  quiz: {
    title: string;
    companyName: string;
    code: string | null;
    theme?: Theme;
    /** The label of the ID the quiz asks for; not every server sends it with the sheet. */
    participantIdLabel?: string | null;
    /** The quiz takes no new sheets any more; not every server sends it. */
    closed?: boolean;
  };
  startedAt: string;
  deadlineAt: string;
  serverTime: string;
  finished: boolean;
  finishedAt: string | null;
  /** Why the sheet ended, as the server recorded it; null while it is open. */
  endedBy: EndedBy | null;
  feedback?: Feedback;
  marks?: Marks;
  /** Null while the marks are hidden. */
  score: number | null;
  maxScore: number;
  passPercent: number | null;
  /** Decided by the server when the sheet is handed in; null before that, without a pass mark or while hidden. */
  passed: boolean | null;
  questions: SheetQuestion[];
}

/**
 * An attempt with the moment this device received it, for the timer (see useSecondsLeft). An
 * older server sends no feedback or marks: it always marked at once and showed everything.
 */
export type Attempt = Omit<AttemptBody, 'feedback' | 'marks' | 'participantId'> & {
  feedback: Feedback;
  marks: Marks;
  participantId: string | null;
  receivedAt: number;
};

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

/** Not passed, and the quiz still takes new sheets: the person may try once more. */
export const canStartAgain = (attempt: Attempt) => attempt.passed === false && !attempt.quiz.closed;

/** Instant feedback marks each answer for good; the other modes save answers as they are chosen. */
export const savesAsYouGo = (feedback: Feedback) => feedback !== 'instant';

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
      invalidatesTags: (_result, error, { attemptId }) => rereadAfter(error, attemptId),
    }),

    /**
     * Saves a choice in the modes that save as you go (on_hand_in, after_close): it replaces the
     * earlier one until the sheet is handed in. The reply carries no mark.
     */
    saveAnswer: build.mutation<SaveResult, { attemptId: string; questionId: string; response: string[] }>({
      query: ({ attemptId, questionId, response }) => ({
        url: `attempts/${attemptId}/answers`,
        method: 'POST',
        body: { questionId, response },
        headers: tokenHeader(attemptId),
      }),
      async onQueryStarted({ attemptId, questionId, response }, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            quizApi.util.updateQueryData('getAttempt', attemptId, (draft) => {
              const question = draft.questions.find((q) => q.id === questionId);
              if (question) question.answer = { response, correct: null };
            }),
          );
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
          dispatch(
            quizApi.util.updateQueryData('getAttempt', attemptId, (draft) => {
              const question = draft.questions.find((q) => q.id === questionId);
              if (question) question.answer = null;
            }),
          );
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

interface ApiErrorBody {
  error?: { code?: string; message?: string; details?: { path: string; message: string }[] };
}

function errorCode(error: FetchBaseQueryError | SerializedError | undefined): string | undefined {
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

/** One saving request state per question in the modes that save as you go. */
export const saveKey = (attemptId: string, questionId: string) => `save:${attemptId}:${questionId}`;

/**
 * How a save or clear in the modes that save as you go went, for the sheet's saver. Clearing an
 * answer the server does not hold is a 204 anyway; a clear refused with 404 (no such question or
 * sheet) leaves nothing saved either, so it counts as done, and the sheet is re-read all the same
 * (rereadAfter) in case it is the sheet that is gone.
 */
export function saveOutcome(
  error: FetchBaseQueryError | SerializedError | undefined,
  clearing: boolean,
): SaveOutcome {
  if (!error) return { kind: 'saved' };
  const status = errorStatus(error);
  if (clearing && status === 404) return { kind: 'saved' };
  const message = sheetErrorMessage(error);
  if (status === 400) return { kind: 'refused', message };
  if (status === 429) return { kind: 'failed', message, failure: 'limit' };
  if (lostConnection(error)) return { kind: 'failed', message, failure: 'network' };
  if (status === undefined || status === 408 || status >= 500)
    return { kind: 'failed', message, failure: 'server' };
  // Time up, handed in, closed, gone, not this device's sheet: the sheet takes no more answers.
  return { kind: 'stopped', message };
}
