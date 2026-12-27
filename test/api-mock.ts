import { vi } from 'vitest';

type Handler = (request: Request) => Response | Promise<Response>;

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The API's error body: { error: { code, message, details? } }. */
export const apiError = (status: number, code: string, message: string, details?: unknown) =>
  json(status, { error: { code, message, ...(details === undefined ? {} : { details }) } });

/** Texts the API answers with today (ZDUNO_server_admin: src/lib, src/modules/public). */
export const API = {
  noRoute: 'This address does not exist. Check the link.',
  noSheet: 'This sheet was not found. Enter the quiz code again to start a new one.',
  quizClosed: 'This quiz is closed. Ask the organizer for a new code.',
  closedWhileAnswering: 'The organizer has closed this quiz.',
  alreadyMarked: 'This question is already marked. Go to the next one.',
  timeUp: 'Time is up. Answers are no longer accepted.',
  hiddenCharacters: 'Remove hidden formatting characters, then try again. Retyping the text helps.',
  notAnOption: 'That option is not part of this question.',
  badFields: 'Some fields are not filled in correctly.',
  serverError: 'Something went wrong on our side. Try again.',
  forbidden: 'This request came from a site that is not allowed.',
  unreadable: 'The request could not be read.',
  tooManyPerAddress: 'Too many requests. Try again in 1 minute.',
  tooManyPerSheet: (seconds: number) => `Too many requests for this sheet. Wait ${seconds} s and try again.`,
  tooManyStarts: (seconds: number) =>
    `Too many people are starting this quiz right now. Wait ${seconds} s and try again.`,
  quizFull: 'This quiz has all the answer sheets it can take. Ask the organizer for a new code.',
  tooManyBadTokens:
    'Too many requests from your network for sheets that are not on ZDUNO. Wait a minute and try again.',
  // Added with the contract of 2026-12-25 (marks later, participant ID). The ID refusals come as
  // 400 participant_id_required / participant_id_not_asked with details on path 'participantId'.
  answerFinal: 'Answers in this quiz are final once marked.',
  idMissing: (label: string) => `Fill in "${label}".`,
  idNotAsked: 'This quiz does not ask for an ID.',
  alreadyHandedIn: 'This sheet is already handed in. Open it to see the result.',
} as const;

/** What the API answers to a saved answer in the modes that mark later: no mark, no score. */
export const saved = (questionId: string) => json(200, { questionId, saved: true });

/** A cleared answer (DELETE …/answers/:questionId). */
export const cleared = () => new Response(null, { status: 204 });

/** Replaces fetch with handlers keyed by "METHOD /path"; unknown routes answer 404 as the API does. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: Request[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    calls.push(request.clone());
    const handler = routes[`${request.method} ${new URL(request.url).pathname}`];
    return handler ? handler(request) : apiError(404, 'not_found', API.noRoute);
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}
