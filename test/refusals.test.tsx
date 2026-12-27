import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Attempt } from '../src/api/types';
import { saveAttempt } from '../src/lib/attempts';
import { API, apiError, json, mockApi } from './api-mock';
import { COVER, renderAt, rowOf, sheet, showQuestion } from './fixtures';

const save = (attempt: Attempt) =>
  saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });

const finished = (attempt: Attempt) =>
  json(200, {
    ...attempt,
    finished: true,
    finishedAt: new Date().toISOString(),
    endedBy: 'handed_in',
    score: 3,
    questions: attempt.questions.map((q) => ({ ...q, answer: { response: ['x'], correct: true } })),
  });

/** Chooses an answer in every question without pressing Mark answer. */
async function chooseAll(typed = '112') {
  const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
  const second = rowOf(/nothing be left/);
  const third = rowOf(/Emergency number/);
  await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
  await showQuestion(2);
  await userEvent.click(within(second).getByRole('checkbox', { name: 'Fire doors' }));
  await showQuestion(3);
  await userEvent.type(within(third).getByRole('textbox', { name: 'Your answer' }), typed);
  return { first, second, third };
}

async function handInAnyway() {
  await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
  await userEvent.click(screen.getByRole('button', { name: 'Hand in anyway' }));
}

/** The footer of the answer sheet, where the hand-in and its messages are. */
const sheetFooter = () => document.querySelector<HTMLElement>('article footer')!;

const marked = (questionId: string) => json(200, { questionId, correct: true, pointsAwarded: 1, score: 1 });

describe('handing in chosen answers one at a time', () => {
  it('sends them one after another, never two at once', async () => {
    const attempt = sheet();
    save(attempt);
    let inFlight = 0;
    let most = 0;
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        const body = (await request.json()) as { questionId: string };
        await new Promise((resolve) => setTimeout(resolve, 20));
        inFlight -= 1;
        return marked(body.questionId);
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => finished(attempt),
    });
    renderAt(`/a/${attempt.id}`);
    await chooseAll();
    await handInAnyway();
    expect(await screen.findByLabelText('Score 3 of 3')).toBeInTheDocument();
    expect(most).toBe(1);
  });

  it('stops at a 429, keeps every choice, and goes on when handed in again', async () => {
    const attempt = sheet();
    save(attempt);
    const sent: string[] = [];
    let limited = true;
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as { questionId: string };
        sent.push(body.questionId);
        if (body.questionId === 'q2' && limited) {
          limited = false;
          return apiError(429, 'too_many_requests', API.tooManyPerSheet(12));
        }
        return marked(body.questionId);
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => finished(attempt),
    });
    renderAt(`/a/${attempt.id}`);
    const { second, third } = await chooseAll();
    await handInAnyway();

    const footer = sheetFooter();
    expect(await within(footer).findByRole('alert')).toHaveTextContent(
      `${API.tooManyPerSheet(12)} The sheet is not handed in yet, and your 2 chosen answers are kept: press Hand in the sheet again after the wait.`,
    );
    // The third answer was not sent into the same limit.
    expect(sent).toEqual(['q1', 'q2']);
    expect(calls.some((call) => call.url.endsWith('/finish'))).toBe(false);
    // A 429 is not followed by a re-read that would be refused as well.
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hand in the sheet' })).toHaveFocus());
    await showQuestion(2);
    expect(within(second).getByRole('checkbox', { name: 'Fire doors' })).toBeChecked();
    await showQuestion(3);
    expect(within(third).getByRole('textbox', { name: 'Your answer' })).toHaveValue('112');

    await handInAnyway();
    expect(await screen.findByLabelText('Score 3 of 3')).toBeInTheDocument();
    expect(sent).toEqual(['q1', 'q2', 'q2', 'q3']);
  });

  it('says to try again when the connection is back, choices kept', async () => {
    const attempt = sheet();
    save(attempt);
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    renderAt(`/a/${attempt.id}`);
    await chooseAll();
    await handInAnyway();
    expect(await within(sheetFooter()).findByRole('alert')).toHaveTextContent(
      'No connection to ZDUNO. Check the internet and try again. The sheet is not handed in yet, and your 3 chosen answers are kept: press Hand in the sheet again when the connection is back.',
    );
  });
});

describe('a typed answer the server refuses', () => {
  it('blocks the hand-in, names the question and puts the server’s words under the line', async () => {
    const attempt = sheet();
    save(attempt);
    const sent: string[] = [];
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as { questionId: string };
        sent.push(body.questionId);
        if (body.questionId === 'q3') return apiError(400, 'invalid_response', API.hiddenCharacters);
        return marked(body.questionId);
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => finished(attempt),
    });
    renderAt(`/a/${attempt.id}`);
    const { third } = await chooseAll('1\u200b12');
    // Looking at another question: the refused one comes back on screen by itself.
    await showQuestion(1);
    await handInAnyway();

    const line = await within(third).findByRole('textbox', { name: 'Your answer' });
    await waitFor(() => expect(line).toHaveFocus());
    expect(line).toHaveAttribute('aria-invalid', 'true');
    expect(line).toHaveAccessibleDescription(API.hiddenCharacters);
    // Shown once, under the line, not again by the button.
    expect(within(third).getAllByRole('alert')).toHaveLength(1);
    const footer = sheetFooter();
    expect(within(footer).getByRole('alert')).toHaveTextContent(
      'Question 3 could not be marked, so the sheet is not handed in yet. Change or clear that answer as the question says, then hand in again.',
    );
    // The other answers were marked all the same; the sheet stays open.
    expect(sent).toEqual(['q1', 'q2', 'q3']);
    expect(calls.some((call) => call.url.endsWith('/finish'))).toBe(false);
    // No re-read after a refusal: nothing changed on the server.
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(1);

    line.blur();
    await userEvent.click(within(footer).getByRole('button', { name: 'Go to question 3' }));
    expect(line).toHaveFocus();

    // Retyping clears the server's words, as editing a field does.
    await userEvent.clear(line);
    await userEvent.type(line, '112');
    expect(line).not.toHaveAttribute('aria-invalid');
    expect(within(third).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the refusal under the line when Mark answer is pressed', async () => {
    const attempt = sheet();
    save(attempt);
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () =>
        apiError(400, 'invalid_response', API.hiddenCharacters),
    });
    renderAt(`/a/${attempt.id}`);
    await screen.findByRole('heading', { name: /electrical fire/ });
    const third = rowOf(/Emergency number/);
    await showQuestion(3);
    const line = within(third).getByRole('textbox', { name: 'Your answer' });
    await userEvent.type(line, '\u202e211');
    await userEvent.click(within(third).getByRole('button', { name: 'Mark answer' }));
    expect(await within(third).findByRole('alert')).toHaveTextContent(API.hiddenCharacters);
    expect(line).toHaveFocus();
    expect(line).toHaveAccessibleDescription(API.hiddenCharacters);
  });

  it('keeps a 429 on Mark answer by the button, in the server’s words', async () => {
    const attempt = sheet();
    save(attempt);
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () =>
        apiError(429, 'too_many_requests', API.tooManyPerSheet(30)),
    });
    renderAt(`/a/${attempt.id}`);
    const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Mark answer' }));
    expect(await within(first).findByRole('alert')).toHaveTextContent(API.tooManyPerSheet(30));
    expect(within(first).getByRole('radio', { name: 'CO₂' })).toBeChecked();
    expect(within(first).getByRole('button', { name: 'Mark answer' })).toHaveFocus();
  });
});

describe('a name the server refuses', () => {
  it('puts the server’s words under the name field and focuses it', async () => {
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      'POST /api/public/quizzes/AB3X9K/attempts': () =>
        apiError(400, 'validation_error', API.badFields, [{ path: 'name', message: API.hiddenCharacters }]),
    });
    renderAt('/q/AB3X9K');
    const name = await screen.findByLabelText('Your name');
    await userEvent.type(name, 'Pat\u200f');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));

    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription(API.hiddenCharacters);
    expect(screen.queryByText(API.badFields)).not.toBeInTheDocument();

    await userEvent.type(name, 'x');
    expect(name).not.toHaveAttribute('aria-invalid');
  });

  it('says how long to wait when too many people start the quiz at once', async () => {
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      'POST /api/public/quizzes/AB3X9K/attempts': () =>
        apiError(429, 'too_many_requests', API.tooManyStarts(8)),
    });
    renderAt('/q/AB3X9K');
    await userEvent.type(await screen.findByLabelText('Your name'), 'Pat');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(API.tooManyStarts(8));
    expect(screen.getByLabelText('Your name')).toHaveValue('Pat');
  });

  it('says that the quiz is full, and starts nothing', async () => {
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      'POST /api/public/quizzes/AB3X9K/attempts': () => apiError(409, 'quiz_full', API.quizFull),
    });
    const router = renderAt('/q/AB3X9K');
    await userEvent.type(await screen.findByLabelText('Your name'), 'Pat');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(API.quizFull);
    expect(router.state.location.pathname).toBe('/q/AB3X9K');
    expect(window.localStorage.getItem('zduno.attempts')).toBeNull();
  });

  it('explains a sheet refused for too many wrong tokens from the network', async () => {
    const attempt = sheet();
    save(attempt);
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () =>
        apiError(429, 'too_many_requests', API.tooManyBadTokens),
    });
    renderAt(`/a/${attempt.id}`);
    expect(await screen.findByRole('heading', { name: 'Could not load your sheet' })).toBeInTheDocument();
    expect(screen.getByText(API.tooManyBadTokens)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
