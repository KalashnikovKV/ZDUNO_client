import type { AttemptBody, EndedBy, Marks, QuizCover } from '../src/api/types';
import { DEMO_QUIZZES, type DemoQuestion, type DemoQuiz } from './quizzes';

/*
 * A stand-in for /api/public/* that lives in the page, for the demo on GitHub Pages only. It
 * answers like ZDUNO_server_admin (src/modules/public) in formats, codes and words, without its
 * limits. Sheets are kept in this tab's sessionStorage: a reload keeps them, closing the tab
 * erases them, and nothing leaves the browser.
 */

const PREFIX = '/api/public';
const KEY = 'zduno.demo.sheets';
const GRACE_MS = 3_000;
/** Nobody closes a demo quiz: the one that shows marks after closing counts as closed by then. */
export const CLOSES_AFTER_MS = 30_000;

interface DemoSheet {
  id: string;
  token: string;
  code: string;
  name: string;
  participantId: string | null;
  startedAt: number;
  deadlineAt: number;
  finishedAt: number | null;
  endedBy: EndedBy | null;
  answers: Record<string, { response: string[]; correct: boolean }>;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: { path: string; message: string }[];
  constructor(status: number, code: string, message: string, details?: { path: string; message: string }[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const pointsOf = (questions: DemoQuestion[]) => questions.reduce((sum, { points }) => sum + points, 0);

const plain = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?…]$/, '');

function cleanResponse(question: DemoQuestion, given: unknown): string[] {
  const values = Array.isArray(given) ? given.filter((value) => typeof value === 'string') : [];
  if (question.type === 'text') {
    const text = values[0]?.trim() ?? '';
    if (!text || text.length > 200)
      throw new Refusal(400, 'invalid_response', 'Type an answer of up to 200 characters.');
    return [text];
  }
  if (values.length === 0) throw new Refusal(400, 'invalid_response', 'Choose an answer first.');
  if (values.some((id) => !question.options.some((option) => option.id === id)))
    throw new Refusal(400, 'invalid_response', 'That option is not part of this question.');
  return [...new Set(values)].sort();
}

const isCorrect = ({ type, key }: DemoQuestion, response: string[]) =>
  type === 'text'
    ? key.some((accepted) => plain(accepted) === plain(response[0] ?? ''))
    : response.length === key.length && response.every((id) => key.includes(id));

function quizOf(code: string): DemoQuiz {
  const quiz = DEMO_QUIZZES.find((candidate) => candidate.code === code.toUpperCase());
  if (!quiz) throw new Refusal(404, 'not_found', 'No quiz with this code. Check the code and try again.');
  return quiz;
}

const coverOf = (quiz: DemoQuiz): QuizCover => ({
  code: quiz.code,
  title: quiz.title,
  description: quiz.description,
  companyName: quiz.companyName,
  theme: quiz.theme,
  questionCount: quiz.questions.length,
  maxScore: pointsOf(quiz.questions),
  timeLimitSeconds: quiz.timeLimitSeconds,
  passPercent: quiz.passPercent,
  feedback: quiz.feedback,
  participantIdLabel: quiz.participantIdLabel,
});

const scoreOf = (quiz: DemoQuiz, sheet: DemoSheet) =>
  pointsOf(quiz.questions.filter(({ id }) => sheet.answers[id]?.correct));

/** The same table as marksFor() on the server. */
function marksOf({ feedback }: DemoQuiz, sheet: DemoSheet, now: number): Marks {
  if (feedback === 'instant') return 'shown';
  if (sheet.finishedAt === null) return 'hidden';
  if (feedback === 'on_hand_in') return 'score_only';
  return now - sheet.finishedAt >= CLOSES_AFTER_MS ? 'shown' : 'hidden';
}

function sheetView(sheet: DemoSheet, now: number): AttemptBody {
  const quiz = quizOf(sheet.code);
  const finished = sheet.finishedAt !== null;
  const marks = marksOf(quiz, sheet, now);
  const maxScore = pointsOf(quiz.questions);
  const score = marks === 'hidden' ? null : scoreOf(quiz, sheet);
  return {
    id: sheet.id,
    participantName: sheet.name,
    participantId: sheet.participantId,
    quiz: {
      title: quiz.title,
      companyName: quiz.companyName,
      code: quiz.code,
      theme: quiz.theme,
      participantIdLabel: quiz.participantIdLabel,
      closed: false,
    },
    startedAt: new Date(sheet.startedAt).toISOString(),
    deadlineAt: new Date(sheet.deadlineAt).toISOString(),
    serverTime: new Date(now).toISOString(),
    finished,
    finishedAt: sheet.finishedAt === null ? null : new Date(sheet.finishedAt).toISOString(),
    endedBy: sheet.endedBy,
    feedback: quiz.feedback,
    marks,
    score,
    maxScore,
    passPercent: quiz.passPercent,
    passed:
      finished && score !== null && quiz.passPercent !== null
        ? score * 100 >= quiz.passPercent * maxScore
        : null,
    questions: quiz.questions.map(({ id, type, prompt, points, options }, position) => {
      const answer = sheet.answers[id];
      return {
        id,
        position,
        type,
        prompt,
        points,
        options,
        answer: answer
          ? { response: answer.response, correct: marks === 'shown' ? answer.correct : null }
          : null,
      };
    }),
  };
}

const line = (value: unknown, max: number) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > 0 && text.length <= max ? text : null;
};

export function createDemoServer(storage: Storage) {
  let sheets: DemoSheet[] = [];
  try {
    sheets = JSON.parse(storage.getItem(KEY) ?? '[]') as DemoSheet[];
  } catch {
    // Storage refused or unreadable: the sheets live in memory until the page is closed.
  }
  const save = () => {
    try {
      storage.setItem(KEY, JSON.stringify(sheets));
    } catch {
      // As above.
    }
  };

  function start(quiz: DemoQuiz, body: { name?: unknown; participantId?: unknown }) {
    const badField = (path: string, message: string) =>
      new Refusal(400, 'validation_error', 'Some fields are not filled in correctly.', [{ path, message }]);
    const name = line(body.name, 60);
    if (!name) throw badField('name', 'Use 1 to 60 characters.');
    const label = quiz.participantIdLabel;
    const participantId = label === null ? null : line(body.participantId, 64);
    if (label !== null && !participantId) throw badField('participantId', `Fill in "${label}".`);
    const now = Date.now();
    const sheet: DemoSheet = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      code: quiz.code,
      name,
      participantId,
      startedAt: now,
      deadlineAt: now + quiz.timeLimitSeconds * 1000,
      finishedAt: null,
      endedBy: null,
      answers: {},
    };
    sheets.push(sheet);
    return json(201, { token: sheet.token, attempt: sheetView(sheet, now) });
  }

  /** The caller's sheet, ended first when its time ran out while nobody was asking. */
  function ownSheet(id: string, token: string | null): DemoSheet {
    const sheet = sheets.find((candidate) => candidate.id === id && candidate.token === token);
    if (!sheet)
      throw new Refusal(
        404,
        'not_found',
        'This sheet was not found. Enter the quiz code again to start a new one.',
      );
    if (sheet.finishedAt === null && sheet.deadlineAt + GRACE_MS < Date.now()) {
      sheet.finishedAt = sheet.deadlineAt;
      sheet.endedBy = 'time_up';
    }
    return sheet;
  }

  function openQuestion(sheet: DemoSheet, questionId: unknown): DemoQuestion {
    if (sheet.endedBy === 'time_up')
      throw new Refusal(409, 'time_up', 'Time is up. Answers are no longer accepted.');
    if (sheet.finishedAt !== null)
      throw new Refusal(
        409,
        'attempt_finished',
        'This sheet is already handed in. Open it to see the result.',
      );
    const question = quizOf(sheet.code).questions.find(({ id }) => id === questionId);
    if (!question) throw new Refusal(404, 'not_found', 'This question is not part of the quiz.');
    return question;
  }

  function answer(sheet: DemoSheet, body: { questionId?: unknown; response?: unknown }) {
    const quiz = quizOf(sheet.code);
    const question = openQuestion(sheet, body.questionId);
    const instant = quiz.feedback === 'instant';
    if (instant && sheet.answers[question.id])
      throw new Refusal(409, 'already_answered', 'This question is already marked. Go to the next one.');
    const response = cleanResponse(question, body.response);
    const correct = isCorrect(question, response);
    sheet.answers[question.id] = { response, correct };
    return json(
      200,
      instant
        ? {
            questionId: question.id,
            correct,
            pointsAwarded: correct ? question.points : 0,
            score: scoreOf(quiz, sheet),
          }
        : { questionId: question.id, saved: true },
    );
  }

  function clear(sheet: DemoSheet, questionId: string) {
    const question = openQuestion(sheet, questionId);
    if (quizOf(sheet.code).feedback === 'instant')
      throw new Refusal(409, 'answer_final', 'Answers in this quiz are final once marked.');
    delete sheet.answers[question.id];
    return new Response(null, { status: 204 });
  }

  async function route(request: Request): Promise<Response> {
    const [, resource, key = '', action, item] = new URL(request.url).pathname
      .slice(PREFIX.length)
      .split('/')
      .map(decodeURIComponent);
    const call = [request.method, resource, action, item && ':id'].filter(Boolean).join(' ');
    const body = async () => JSON.parse(await request.text()) as Record<string, unknown>;

    if (call === 'GET quizzes') return json(200, coverOf(quizOf(key)));
    if (call === 'POST quizzes attempts') return start(quizOf(key), await body());

    if (resource === 'attempts') {
      const sheet = ownSheet(key, request.headers.get('X-Attempt-Token'));
      switch (call) {
        case 'GET attempts':
          return json(200, sheetView(sheet, Date.now()));
        case 'POST attempts answers':
          return answer(sheet, await body());
        case 'DELETE attempts answers :id':
          return clear(sheet, item ?? '');
        case 'POST attempts finish':
          if (sheet.finishedAt === null) {
            sheet.finishedAt = Date.now();
            sheet.endedBy = 'handed_in';
          }
          return json(200, sheetView(sheet, Date.now()));
        case 'DELETE attempts':
          sheets = sheets.filter((candidate) => candidate !== sheet);
          return new Response(null, { status: 204 });
      }
    }
    throw new Refusal(404, 'not_found', 'This address does not exist. Check the link.');
  }

  /** Answers a request of the app the way the API would. */
  return async function handle(request: Request): Promise<Response> {
    try {
      return await route(request);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const { status, code, message, details } = error;
      return json(status, { error: { code, message, details } });
    } finally {
      save();
    }
  };
}
