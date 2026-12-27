import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptBody } from '../src/api/types';
import { DEMO_QUIZZES } from '../demo/quizzes';
import { CLOSES_AFTER_MS, createDemoServer } from '../demo/server';

/* The stand-in for the API behind the demo on GitHub Pages (demo/). */

let handle: ReturnType<typeof createDemoServer>;
beforeEach(() => {
  window.sessionStorage.clear();
  handle = createDemoServer(window.sessionStorage);
});
afterEach(() => vi.useRealTimers());

async function call(method: string, path: string, body?: unknown, token = '') {
  const response = await handle(
    new Request(`http://localhost/api/public${path}`, {
      method,
      headers: { 'X-Attempt-Token': token },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
  const text = await response.text();
  return { status: response.status, text, body: text ? JSON.parse(text) : undefined };
}

async function start(code: string, person: object = { name: 'Pat' }) {
  const { status, body } = await call('POST', `/quizzes/${code}/attempts`, person);
  expect(status).toBe(201);
  const { token, attempt } = body as { token: string; attempt: AttemptBody };
  return {
    attempt,
    token,
    send: (method: string, path = '', payload?: unknown) =>
      call(method, `/attempts/${attempt.id}${path}`, payload, token),
  };
}

const quiz = (code: string) => DEMO_QUIZZES.find((candidate) => candidate.code === code)!;

describe('the demo server', () => {
  it('opens every quiz it lists, without the key', async () => {
    for (const { code, questions } of DEMO_QUIZZES) {
      expect(code).toMatch(/^[A-Z2-9]{6}$/);
      const cover = await call('GET', `/quizzes/${code}`);
      expect(cover.body).toMatchObject({ code, questionCount: questions.length });
      const { attempt } = await start(code, {
        name: 'Pat',
        ...(quiz(code).participantIdLabel && { participantId: '7' }),
      });
      expect(cover.text + JSON.stringify(attempt)).not.toContain('"key"');
      for (const question of questions) {
        // Every key is one of the options, so the quiz can be passed.
        if (question.type !== 'text')
          expect(question.options.map(({ id }) => id)).toEqual(expect.arrayContaining(question.key));
      }
    }
    expect((await call('GET', '/quizzes/ZZZZZZ')).status).toBe(404);
  });

  it('marks each answer at once and for good in the instant mode', async () => {
    const { send } = await start('CAFE24');
    const right = await send('POST', '/answers', { questionId: 'q1', response: ['o1'] });
    expect(right.body).toEqual({ questionId: 'q1', correct: true, pointsAwarded: 1, score: 1 });
    const typed = await send('POST', '/answers', { questionId: 'q3', response: ['  CREMA. '] });
    expect(typed.body).toMatchObject({ correct: true, score: 2 });
    const again = await send('POST', '/answers', { questionId: 'q1', response: ['o2'] });
    expect([again.status, again.body.error.code]).toEqual([409, 'already_answered']);
    const empty = await send('POST', '/answers', { questionId: 'q3', response: ['  '] });
    expect(empty.status).toBe(409);
  });

  it('saves and clears answers, then shows only the score in the on-hand-in mode', async () => {
    const { send } = await start('TEAM24');
    const saved = await send('POST', '/answers', { questionId: 'q1', response: ['o1'] });
    expect(saved.body).toEqual({ questionId: 'q1', saved: true });
    await send('POST', '/answers', { questionId: 'q1', response: ['o3'] });
    await send('POST', '/answers', { questionId: 'q3', response: ['Kyoto'] });
    expect((await send('DELETE', '/answers/q3')).status).toBe(204);
    expect((await send('GET')).body).toMatchObject({ marks: 'hidden', score: null });

    const done = (await send('POST', '/finish')).body as AttemptBody;
    expect(done).toMatchObject({ marks: 'score_only', score: 1, endedBy: 'handed_in' });
    expect(done.questions[0]?.answer).toEqual({ response: ['o3'], correct: null });
    expect(done.questions[2]?.answer).toBeNull();
    const late = await send('POST', '/answers', { questionId: 'q2', response: ['o1'] });
    expect(late.body.error.code).toBe('attempt_finished');
  });

  it('asks for the ID and shows the marks once the quiz counts as closed', async () => {
    const refused = await call('POST', '/quizzes/SAFE24/attempts', { name: 'Pat' });
    expect(refused.status).toBe(400);
    expect(refused.body.error.details[0].path).toBe('participantId');

    vi.useFakeTimers({ toFake: ['Date'] });
    const { send } = await start('SAFE24', { name: 'Pat', participantId: '1207' });
    for (const { id, key } of quiz('SAFE24').questions) {
      await send('POST', '/answers', {
        questionId: id,
        response: id === 'q4' ? [key[0]] : key,
      });
    }
    expect((await send('POST', '/finish')).body).toMatchObject({
      marks: 'hidden',
      score: null,
      passed: null,
    });
    vi.setSystemTime(Date.now() + CLOSES_AFTER_MS);
    expect((await send('GET')).body).toMatchObject({ marks: 'shown', score: 4, passed: true });
  });

  it('keeps a sheet over a reload, for its owner only, until it is deleted', async () => {
    const { attempt, token, send } = await start('CAFE24');
    await send('POST', '/answers', { questionId: 'q1', response: ['o1'] });
    handle = createDemoServer(window.sessionStorage);
    expect((await send('GET')).body).toMatchObject({ participantName: 'Pat', score: 1 });
    expect((await call('GET', `/attempts/${attempt.id}`, undefined, 'someone-else')).status).toBe(404);
    expect((await call('DELETE', `/attempts/${attempt.id}`, undefined, token)).status).toBe(204);
    expect((await send('GET')).status).toBe(404);
  });

  it('ends a sheet whose time ran out', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { send } = await start('CAFE24');
    vi.setSystemTime(Date.now() + 6 * 60_000);
    const late = await send('POST', '/answers', { questionId: 'q1', response: ['o1'] });
    expect(late.body.error.code).toBe('time_up');
    expect((await send('GET')).body).toMatchObject({ finished: true, endedBy: 'time_up' });
  });
});

describe('the production app', () => {
  it('never reaches into demo/, which holds the answers of the demo quizzes', () => {
    const sources = import.meta.glob<string>(['../src/**/*.{ts,tsx}', '../index.html'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    expect(Object.keys(sources).length).toBeGreaterThan(30);
    for (const [file, source] of Object.entries(sources)) expect(source, file).not.toMatch(/demo\//);
  });
});
