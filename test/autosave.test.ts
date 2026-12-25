import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnswerSaver, LIMIT_PAUSE_MS, TYPING_PAUSE_MS, type SaveOutcome } from '../src/lib/autosave';

/** A server whose replies the test hands out one by one. */
function fakeServer() {
  const sent: { questionId: string; response: string[]; reply: (outcome: SaveOutcome) => void }[] = [];
  let inFlight = 0;
  let most = 0;
  const send = (questionId: string, response: string[]) =>
    new Promise<SaveOutcome>((resolve) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      sent.push({
        questionId,
        response,
        reply: (outcome) => {
          inFlight -= 1;
          resolve(outcome);
        },
      });
    });
  return { sent, send, most: () => most };
}

const QUESTIONS = [
  { id: 'q1', answer: null },
  { id: 'q2', answer: null },
  { id: 'q3', answer: { response: ['112'] } },
];

/** Lets the saver's promises settle. */
const settle = () => vi.advanceTimersByTimeAsync(0);

const ok: SaveOutcome = { kind: 'saved' };
const limit: SaveOutcome = { kind: 'failed', message: 'Too many requests for this sheet.', failure: 'limit' };
const offline: SaveOutcome = { kind: 'failed', message: 'No connection to ZDUNO.', failure: 'network' };

describe('saving answers as they are chosen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const server = fakeServer();
    const saver = new AnswerSaver(server.send);
    saver.sync(QUESTIONS);
    return { server, saver };
  }

  it('sends a choice at once and a typed answer after a pause in typing', async () => {
    const { server, saver } = setup();
    saver.choose('q1', ['o2']);
    await settle();
    expect(server.sent.map((s) => [s.questionId, s.response])).toEqual([['q1', ['o2']]]);
    expect(saver.status('q1')).toEqual({ kind: 'saving' });
    server.sent[0]!.reply(ok);
    await settle();
    expect(saver.status('q1')).toEqual({ kind: 'saved' });

    saver.choose('q2', ['1'], TYPING_PAUSE_MS);
    saver.choose('q2', ['11'], TYPING_PAUSE_MS);
    await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS - 1);
    expect(server.sent).toHaveLength(1);
    saver.choose('q2', ['112'], TYPING_PAUSE_MS);
    await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS);
    expect(server.sent.map((s) => s.response)).toEqual([['o2'], ['112']]);
  });

  it('sends a typed answer at once when the line is left', async () => {
    const { server, saver } = setup();
    saver.choose('q2', ['112'], TYPING_PAUSE_MS);
    saver.flush('q2');
    await settle();
    expect(server.sent.map((s) => s.response)).toEqual([['112']]);
  });

  it('never sends two at once, and the latest choice wins', async () => {
    const { server, saver } = setup();
    saver.choose('q1', ['o1']);
    await settle();
    // Changed twice while the first is on its way, and another question too.
    saver.choose('q1', ['o2']);
    saver.choose('q2', ['112']);
    saver.choose('q1', ['o3']);
    await settle();
    expect(server.sent).toHaveLength(1);
    server.sent[0]!.reply(ok);
    await settle();
    server.sent[1]!.reply(ok);
    await settle();
    server.sent[2]!.reply(ok);
    await settle();
    expect(server.sent.map((s) => `${s.questionId} ${s.response.join()}`)).toEqual([
      'q1 o1',
      'q2 112',
      'q1 o3',
    ]);
    expect(server.most()).toBe(1);
    expect(saver.chosen('q1')).toEqual(['o3']);
    expect(saver.status('q1')).toEqual({ kind: 'saved' });
    expect(saver.unsavedCount()).toBe(0);
  });

  it('sends nothing for a choice that is back to what the server holds', async () => {
    const { server, saver } = setup();
    saver.choose('q3', ['113'], TYPING_PAUSE_MS);
    saver.choose('q3', ['112'], TYPING_PAUSE_MS);
    await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS * 2);
    expect(server.sent).toHaveLength(0);
    expect(saver.status('q3')).toEqual({ kind: 'saved' });
    // The same boxes ticked in another order are the same answer.
    saver.choose('q1', ['o1', 'o2']);
    await settle();
    server.sent[0]!.reply(ok);
    await settle();
    saver.choose('q1', ['o2', 'o1']);
    await settle();
    expect(server.sent).toHaveLength(1);
  });

  it('clears an answer the server holds, and sends nothing to clear one it does not', async () => {
    const { server, saver } = setup();
    saver.choose('q3', []);
    await settle();
    expect(server.sent.map((s) => [s.questionId, s.response])).toEqual([['q3', []]]);
    server.sent[0]!.reply(ok);
    await settle();
    expect(saver.status('q3')).toEqual({ kind: 'saved' });
    expect(saver.chosen('q3')).toEqual([]);
    saver.choose('q1', []);
    await settle();
    expect(server.sent).toHaveLength(1);
  });

  it('waits after a 429 with every choice kept, then goes on by itself', async () => {
    const { server, saver } = setup();
    saver.choose('q1', ['o1']);
    await settle();
    server.sent[0]!.reply(limit);
    await settle();
    expect(saver.status('q1')).toEqual({ kind: 'failed', message: limit.message, failure: 'limit' });
    // Chosen during the pause: kept, not sent into the same limit.
    saver.choose('q2', ['112']);
    await settle();
    expect(server.sent).toHaveLength(1);
    expect(saver.status('q2')).toMatchObject({ kind: 'failed', failure: 'limit' });
    expect(saver.chosen('q2')).toEqual(['112']);

    await vi.advanceTimersByTimeAsync(LIMIT_PAUSE_MS);
    expect(server.sent.map((s) => s.questionId)).toEqual(['q1', 'q1']);
    server.sent[1]!.reply(ok);
    await settle();
    server.sent[2]!.reply(ok);
    await settle();
    expect(server.sent.map((s) => s.questionId)).toEqual(['q1', 'q1', 'q2']);
    expect(saver.unsavedCount()).toBe(0);
  });

  it('tries again at once when asked, even during the pause', async () => {
    const { server, saver } = setup();
    saver.choose('q1', ['o1']);
    await settle();
    server.sent[0]!.reply(limit);
    await settle();
    void saver.retry();
    await settle();
    expect(server.sent).toHaveLength(2);
  });

  it('leaves answers not saved after a lost connection, until tried again', async () => {
    const { server, saver } = setup();
    saver.choose('q1', ['o1']);
    saver.choose('q2', ['112']);
    await settle();
    server.sent[0]!.reply(offline);
    await settle();
    // The one waiting behind it was not sent into a dead connection.
    expect(server.sent).toHaveLength(1);
    expect(saver.status('q1')).toEqual({ kind: 'failed', message: offline.message, failure: 'network' });
    expect(saver.status('q2')).toMatchObject({ kind: 'failed', failure: 'network' });

    void saver.retry();
    await settle();
    server.sent[1]!.reply(ok);
    await settle();
    server.sent[2]!.reply(ok);
    await settle();
    expect(saver.unsavedCount()).toBe(0);
  });

  it('keeps a refused answer as it is until it is changed, and the hand-in names it', async () => {
    const { server, saver } = setup();
    saver.choose('q2', ['1\u200b12']);
    await settle();
    server.sent[0]!.reply({ kind: 'refused', message: 'Remove hidden formatting characters.' });
    await settle();
    expect(saver.status('q2')).toEqual({ kind: 'refused', message: 'Remove hidden formatting characters.' });
    expect(await saver.saveAll()).toEqual({ kind: 'refused', questionIds: ['q2'] });
    // Not sent again unchanged.
    expect(server.sent).toHaveLength(1);
    saver.choose('q2', ['112']);
    await settle();
    expect(saver.status('q2')).toEqual({ kind: 'saving' });
    expect(server.sent).toHaveLength(2);
  });

  it('stops for good when the sheet takes no more answers', async () => {
    const { server, saver } = setup();
    saver.choose('q1', ['o1']);
    saver.choose('q2', ['112']);
    await settle();
    server.sent[0]!.reply({ kind: 'stopped', message: 'Time is up.' });
    await settle();
    saver.choose('q1', ['o2']);
    await vi.advanceTimersByTimeAsync(LIMIT_PAUSE_MS);
    expect(server.sent).toHaveLength(1);
    expect(saver.status('q1')).toEqual({ kind: 'stopped', message: 'Time is up.' });
  });

  it('saves everything waiting on hand-in, a typed answer before its pause too', async () => {
    const { server, saver } = setup();
    saver.choose('q2', ['112'], TYPING_PAUSE_MS);
    const done = saver.saveAll();
    await settle();
    expect(server.sent.map((s) => s.response)).toEqual([['112']]);
    server.sent[0]!.reply(ok);
    expect(await done).toBeNull();
  });

  it('says why the hand-in could not save everything', async () => {
    const { server, saver } = setup();
    saver.choose('q1', ['o1']);
    saver.choose('q2', ['112']);
    const done = saver.saveAll();
    await settle();
    server.sent[0]!.reply(ok);
    await settle();
    server.sent[1]!.reply(limit);
    expect(await done).toEqual({ kind: 'stopped', message: limit.message, waiting: 1, failure: 'limit' });
  });

  it('follows the server for questions not changed here', () => {
    const { saver } = setup();
    saver.choose('q1', ['o1']);
    saver.sync([
      { id: 'q1', answer: { response: ['o2'] } },
      { id: 'q2', answer: { response: ['999'] } },
      { id: 'q3', answer: null },
    ]);
    expect(saver.chosen('q1')).toEqual(['o1']);
    expect(saver.chosen('q2')).toEqual(['999']);
    expect(saver.chosen('q3')).toEqual([]);
  });
});
