import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Attempt, Feedback } from '../src/api/quizApi';
import { saveAttempt } from '../src/lib/attempts';
import { LIMIT_PAUSE_MS } from '../src/lib/autosave';
import { API, apiError, cleared, json, mockApi, saved } from './api-mock';
import { COVER, renderAt, rowOf, sheet, showQuestion } from './fixtures';

const save = (attempt: Attempt) =>
  saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });

/** An open sheet of a quiz that marks later: the server hides every mark while it is open. */
const later = (feedback: Feedback = 'on_hand_in', overrides: Partial<Attempt> = {}) =>
  sheet({ feedback, marks: 'hidden', score: null, ...overrides });

const stored = () =>
  JSON.parse(window.localStorage.getItem('zduno.attempts') ?? '[]') as {
    attemptId: string;
    finishedAt?: number;
    awaitingMarks?: boolean;
  }[];

const rows = async () => {
  const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
  const second = rowOf(/nothing be left/);
  const third = rowOf(/Emergency number/);
  return { first, second, third };
};

type Body = { questionId: string; response: string[] };

describe('the cover says when marks appear', () => {
  it.each([
    ['instant', 'You see each mark as soon as you mark an answer.'],
    ['on_hand_in', 'You see your score when you hand in the sheet. You can change answers until then.'],
    [
      'after_close',
      'Your marks appear after the organizer closes the quiz. You can change answers until you hand in.',
    ],
  ] as const)('in the quiz’s own words (%s)', async (feedback, line) => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, { ...COVER, feedback }) });
    renderAt('/q/AB3X9K');
    const marks = await screen.findByText('Marks');
    expect(marks.nextElementSibling).toHaveTextContent(line);
    expect(
      screen.getByText(
        feedback === 'instant'
          ? 'The timer starts when you press Start. Each answer is final once marked.'
          : 'The timer starts when you press Start. Each answer is saved as you choose it.',
      ),
    ).toBeInTheDocument();
  });

  it('says marks come at once for an older server that does not send the setting', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, { ...COVER, feedback: undefined }) });
    renderAt('/q/AB3X9K');
    expect(await screen.findByText('You see each mark as soon as you mark an answer.')).toBeInTheDocument();
  });
});

describe('an ID next to the name', () => {
  const asking = { ...COVER, participantIdLabel: 'Employee number' };

  it('asks for it under the organizer’s label, requires it, and sends it trimmed', async () => {
    const attempt = sheet({
      participantId: 'E-4711',
      quiz: { ...sheet().quiz, participantIdLabel: 'Employee number' },
    });
    const calls = mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, asking),
      'POST /api/public/quizzes/AB3X9K/attempts': () => json(201, { token: 't'.repeat(43), attempt }),
    });
    const router = renderAt('/q/AB3X9K');
    const id = await screen.findByLabelText('Employee number');
    expect(id).toHaveAccessibleDescription('Only the organizer sees it, next to your name.');

    await userEvent.type(screen.getByLabelText('Your name'), 'Pat');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    expect(id).toHaveFocus();
    expect(id).toHaveAccessibleDescription('Fill this in. The organizer needs it to find your result.');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    await userEvent.type(id, '  E-4711 ');
    expect(id).not.toHaveAttribute('aria-invalid');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/a/${attempt.id}`));
    expect(await calls.find((call) => call.method === 'POST')!.json()).toEqual({
      name: 'Pat',
      participantId: 'E-4711',
    });
    // The sheet shows it next to the name, under the organizer's label.
    const shown = await screen.findByText('E-4711');
    expect(shown.closest('dd')).toHaveTextContent('Employee number:E-4711');
  });

  it('focuses the name first when both are missing', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, asking) });
    renderAt('/q/AB3X9K');
    await userEvent.click(await screen.findByRole('button', { name: 'Start the quiz' }));
    expect(screen.getByLabelText('Your name')).toHaveFocus();
    expect(screen.getByLabelText('Employee number')).toHaveAttribute('aria-invalid', 'true');
  });

  it.each([
    ['validation_error', API.badFields, API.hiddenCharacters],
    // The organizer added the label after this cover was read: the server asks for the ID.
    ['participant_id_required', API.idMissing('Employee number'), API.idMissing('Employee number')],
  ])('puts the server’s refusal of the ID under its field (%s)', async (code, message, detail) => {
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, asking),
      'POST /api/public/quizzes/AB3X9K/attempts': () =>
        apiError(400, code, message, [{ path: 'participantId', message: detail }]),
    });
    renderAt('/q/AB3X9K');
    await userEvent.type(await screen.findByLabelText('Your name'), 'Pat');
    const id = screen.getByLabelText('Employee number');
    await userEvent.type(id, '47\u200b11');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    await waitFor(() => expect(id).toHaveFocus());
    expect(id).toHaveAccessibleDescription(detail);
    expect(screen.getByLabelText('Your name')).not.toHaveAttribute('aria-invalid');
    expect(screen.getAllByText(detail)).toHaveLength(1);
    expect(screen.queryByText(API.badFields)).not.toBeInTheDocument();
  });

  it('says what the server says when it no longer asks for an ID this cover asked for', async () => {
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, asking),
      'POST /api/public/quizzes/AB3X9K/attempts': () =>
        apiError(400, 'participant_id_not_asked', API.idNotAsked, [
          { path: 'participantId', message: API.idNotAsked },
        ]),
    });
    renderAt('/q/AB3X9K');
    await userEvent.type(await screen.findByLabelText('Your name'), 'Pat');
    const id = screen.getByLabelText('Employee number');
    await userEvent.type(id, '4711');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    await waitFor(() => expect(id).toHaveAccessibleDescription(API.idNotAsked));
  });

  it('sends only the name when the quiz does not ask for an ID', async () => {
    const attempt = sheet();
    const calls = mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      'POST /api/public/quizzes/AB3X9K/attempts': () => json(201, { token: 't'.repeat(43), attempt }),
    });
    renderAt('/q/AB3X9K');
    await userEvent.type(await screen.findByLabelText('Your name'), 'Pat');
    expect(screen.queryByLabelText('Employee number')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    expect(await calls.find((call) => call.method === 'POST')!.json()).toEqual({ name: 'Pat' });
  });
});

describe('a sheet that saves answers as they are chosen', () => {
  it('has no Mark answer, saves a choice at once, and can change and clear it', async () => {
    const attempt = later();
    save(attempt);
    const sent: string[] = [];
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as Body;
        sent.push(`save ${body.questionId} ${body.response.join(',')}`);
        return saved(body.questionId);
      },
      [`DELETE /api/public/attempts/${attempt.id}/answers/q1`]: (request) => {
        sent.push(`clear q1 ${request.headers.get('x-attempt-token')}`);
        return cleared();
      },
    });
    renderAt(`/a/${attempt.id}`);
    const { first } = await rows();
    expect(screen.queryByRole('button', { name: 'Mark answer' })).not.toBeInTheDocument();
    expect(screen.getByText(/Each answer is saved by itself/)).toBeInTheDocument();

    await userEvent.click(within(first).getByRole('radio', { name: 'Water' }));
    expect(await within(first).findByText('Saved')).toBeInTheDocument();
    expect(screen.getByText('Answered', { selector: 'dt' }).nextElementSibling).toHaveTextContent('1 of 3');
    // No mark: the server says nothing about it yet.
    expect(within(first).queryByRole('img')).not.toBeInTheDocument();

    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(await within(first).findByText('Saved')).toBeInTheDocument();
    expect(within(first).getByRole('radio', { name: 'CO₂' })).toBeChecked();

    await userEvent.click(within(first).getByRole('button', { name: 'Clear answer' }));
    expect(await within(first).findByText('Cleared')).toBeInTheDocument();
    expect(within(first).getByRole('radio', { name: 'Water' })).toHaveFocus();
    expect(within(first).getByRole('radio', { name: 'CO₂' })).not.toBeChecked();
    expect(sent).toEqual(['save q1 o1', 'save q1 o2', 'clear q1 token']);
    expect(screen.getByText('Answered', { selector: 'dt' }).nextElementSibling).toHaveTextContent('0 of 3');
  });

  it('saves a typed answer after a pause in typing, and when the line is left', async () => {
    const attempt = later('after_close');
    save(attempt);
    const bodies: Body[] = [];
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as Body;
        bodies.push(body);
        return saved(body.questionId);
      },
      [`DELETE /api/public/attempts/${attempt.id}/answers/q3`]: () => cleared(),
    });
    renderAt(`/a/${attempt.id}`);
    const { third } = await rows();
    await showQuestion(3);
    const line = within(third).getByRole('textbox', { name: 'Your answer' });
    await userEvent.type(line, ' 112 ');
    // Typing: nothing sent per key.
    expect(bodies).toHaveLength(0);
    expect(within(third).getByText('Saving…')).toBeInTheDocument();
    expect(await within(third).findByText('Saved', undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(bodies).toEqual([{ questionId: 'q3', response: ['112'] }]);
    expect(line).toHaveValue(' 112 ');

    await userEvent.type(line, '0');
    await userEvent.tab();
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual({ questionId: 'q3', response: ['112 0'] });

    await userEvent.clear(line);
    await userEvent.tab();
    expect(await within(third).findByText('Cleared')).toBeInTheDocument();
  });

  it('never sends two saves at once, and the latest choice wins', async () => {
    const attempt = later();
    save(attempt);
    let inFlight = 0;
    let most = 0;
    const bodies: string[] = [];
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        const body = (await request.json()) as Body;
        bodies.push(`${body.questionId} ${body.response.join(',')}`);
        await new Promise((resolve) => setTimeout(resolve, 60));
        inFlight -= 1;
        return saved(body.questionId);
      },
    });
    renderAt(`/a/${attempt.id}`);
    const { first, second } = await rows();
    await showQuestion(2);
    await userEvent.click(within(second).getByRole('checkbox', { name: 'Escape routes' }));
    await userEvent.click(within(second).getByRole('checkbox', { name: 'Fire doors' }));
    await showQuestion(1);
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await showQuestion(2);
    await userEvent.click(within(second).getByRole('checkbox', { name: 'Your locker' }));
    await waitFor(() => expect(within(second).getByText('Saved')).toBeInTheDocument(), { timeout: 2000 });
    expect(within(first).getByText('Saved')).toBeInTheDocument();
    expect(most).toBe(1);
    // The first went at once; what was chosen while it was on its way went after it, latest only.
    expect(bodies[0]).toBe('q2 o1');
    expect(bodies.at(-1)).toMatch(/^q[12] /);
    expect(bodies.filter((body) => body.startsWith('q2')).at(-1)).toBe('q2 o1,o2,o3');
    expect(bodies.length).toBeLessThan(4);
  });

  it('pauses after a 429, keeps the choice and says so, then saves it after the wait', async () => {
    const attempt = later();
    save(attempt);
    let limited = true;
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as Body;
        if (limited) {
          limited = false;
          return apiError(429, 'too_many_requests', API.tooManyPerSheet(12));
        }
        return saved(body.questionId);
      },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt(`/a/${attempt.id}`);
    const { first } = await rows();
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    expect(await within(first).findByRole('alert')).toHaveTextContent(
      `${API.tooManyPerSheet(12)} Your choice is kept and saved after the wait.`,
    );
    expect(within(first).getByText('Not saved')).toBeInTheDocument();
    expect(within(first).getByRole('radio', { name: 'CO₂' })).toBeChecked();
    // No re-read into the same limit.
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIMIT_PAUSE_MS);
    });
    expect(await within(first).findByText('Saved')).toBeInTheDocument();
    expect(within(first).queryByRole('alert')).not.toBeInTheDocument();
    expect(calls.filter((call) => call.url.endsWith('/answers'))).toHaveLength(2);
  });

  it('says Not saved when the connection drops, and saves on Try again', async () => {
    const attempt = later();
    save(attempt);
    let reachable = false;
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        if (!reachable) throw new TypeError('Failed to fetch');
        return saved(((await request.json()) as Body).questionId);
      },
    });
    renderAt(`/a/${attempt.id}`);
    const { first } = await rows();
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    expect(await within(first).findByRole('alert')).toHaveTextContent(
      'No connection to ZDUNO. Check the internet and try again. Your choice is kept.',
    );
    // Leaving now would lose it: the browser asks first.
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);

    reachable = true;
    await userEvent.click(within(first).getByRole('button', { name: 'Try again' }));
    const status = await within(first).findByText('Saved');
    // Focus stays in the question, where Try again was.
    expect(status).toHaveFocus();
    const calm = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(calm);
    expect(calm.defaultPrevented).toBe(false);
  });

  it('puts a refused typed answer’s reason under the line and keeps the sheet from being handed in', async () => {
    const attempt = later();
    save(attempt);
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () =>
        apiError(400, 'invalid_response', API.hiddenCharacters),
    });
    renderAt(`/a/${attempt.id}`);
    const { third } = await rows();
    await showQuestion(3);
    const line = within(third).getByRole('textbox', { name: 'Your answer' });
    await userEvent.type(line, '1\u200b12');
    await userEvent.tab();
    await waitFor(() => expect(line).toHaveAccessibleDescription(API.hiddenCharacters));
    expect(within(third).getByText('Not saved')).toBeInTheDocument();
    expect(within(third).getAllByRole('alert')).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hand in anyway' }));
    const footer = document.querySelector<HTMLElement>('article footer')!;
    expect(await within(footer).findByRole('alert')).toHaveTextContent(
      'Question 3 could not be saved, so the sheet is not handed in yet.',
    );
    await waitFor(() => expect(line).toHaveFocus());
    expect(calls.some((call) => call.url.endsWith('/finish'))).toBe(false);
    // The refused answer was not sent again unchanged.
    expect(calls.filter((call) => call.url.endsWith('/answers'))).toHaveLength(1);
  });

  it('saves what is still waiting, then hands the sheet in', async () => {
    const attempt = later('on_hand_in');
    save(attempt);
    const order: string[] = [];
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as Body;
        order.push(`save ${body.questionId} ${body.response.join(',')}`);
        return saved(body.questionId);
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        order.push('finish');
        return json(200, {
          ...attempt,
          finished: true,
          finishedAt: new Date(Date.parse(attempt.startedAt) + 30_000).toISOString(),
          endedBy: 'handed_in',
          marks: 'score_only',
          score: 2,
          passPercent: 60,
          passed: true,
          questions: attempt.questions.map((q) => ({
            ...q,
            answer: q.id === 'q2' ? null : { response: q.id === 'q1' ? ['o2'] : ['112'], correct: null },
          })),
        });
      },
    });
    renderAt(`/a/${attempt.id}`);
    const { first, third } = await rows();
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await within(first).findByText('Saved');
    // Typed, and handed in before the pause in typing is over.
    await showQuestion(3);
    await userEvent.type(within(third).getByRole('textbox', { name: 'Your answer' }), '112');
    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    expect(screen.getByText('One question is still blank. Blank answers score 0.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hand in anyway' }));

    expect(await screen.findByLabelText('Score 2 of 3')).toBeInTheDocument();
    expect(order).toEqual(['save q1 o2', 'save q3 112', 'finish']);
  });

  it('stops the hand-in at a 429 with the unsaved answer kept', async () => {
    const attempt = later();
    save(attempt);
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () =>
        apiError(429, 'too_many_requests', API.tooManyPerSheet(20)),
    });
    renderAt(`/a/${attempt.id}`);
    const { third } = await rows();
    await showQuestion(3);
    await userEvent.type(within(third).getByRole('textbox', { name: 'Your answer' }), '112');
    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hand in anyway' }));
    const footer = document.querySelector<HTMLElement>('article footer')!;
    expect(await within(footer).findByRole('alert')).toHaveTextContent(
      `${API.tooManyPerSheet(20)} The sheet is not handed in yet, and your unsaved answer is kept: press Hand in the sheet again after the wait.`,
    );
    expect(within(third).getByRole('textbox', { name: 'Your answer' })).toHaveValue('112');
    expect(calls.some((call) => call.url.endsWith('/finish'))).toBe(false);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hand in the sheet' })).toHaveFocus());
  });

  it('opens with the answers the server already holds, still open to change', async () => {
    const attempt = later('after_close', {
      questions: sheet().questions.map((q) =>
        q.id === 'q3' ? { ...q, answer: { response: ['112'], correct: null } } : q,
      ),
    });
    save(attempt);
    mockApi({ [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt) });
    renderAt(`/a/${attempt.id}`);
    const { third } = await rows();
    await showQuestion(3);
    const line = within(third).getByRole('textbox', { name: 'Your answer' });
    expect(line).toHaveValue('112');
    expect(line).toBeEnabled();
    expect(within(third).getByText('Saved')).toBeInTheDocument();
  });

  it('saves the typed answer and hands in by itself when time runs out', async () => {
    const attempt = later('after_close', { deadlineAt: new Date(Date.now() + 1500).toISOString() });
    save(attempt);
    const order: string[] = [];
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as Body;
        order.push(`save ${body.questionId}`);
        return saved(body.questionId);
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        order.push('finish');
        return json(200, {
          ...attempt,
          finished: true,
          finishedAt: attempt.deadlineAt,
          endedBy: 'time_up',
          questions: attempt.questions.map((q) =>
            q.id === 'q3' ? { ...q, answer: { response: ['112'], correct: null } } : q,
          ),
        });
      },
    });
    renderAt(`/a/${attempt.id}`);
    const { third } = await rows();
    // Still typing at 0:00: the pause would end after the deadline.
    await showQuestion(3);
    await userEvent.type(within(third).getByRole('textbox', { name: 'Your answer' }), '11');
    await new Promise((resolve) => setTimeout(resolve, 600));
    await userEvent.type(within(third).getByRole('textbox', { name: 'Your answer' }), '2');
    expect(
      await screen.findByRole('heading', { name: 'Your sheet is handed in.' }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(order).toEqual(['save q3', 'finish']);
    expect(screen.getByText('Time is up.')).toBeInTheDocument();
  });
});

describe('the result, as far as the server shows it', () => {
  const handedIn = (overrides: Partial<Attempt>) =>
    sheet({
      finished: true,
      finishedAt: new Date().toISOString(),
      endedBy: 'handed_in',
      questions: sheet().questions.map((q) =>
        q.id === 'q2' ? q : { ...q, answer: { response: q.id === 'q1' ? ['o2'] : ['112'], correct: null } },
      ),
      ...overrides,
    });

  it('shows the score and the verdict, but not which answers were right (score_only)', async () => {
    const done = handedIn({
      feedback: 'on_hand_in',
      marks: 'score_only',
      score: 1,
      passPercent: 60,
      passed: false,
    });
    save(done);
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    expect(await screen.findByLabelText('Score 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Not passed' })).toBeInTheDocument();
    expect(screen.getByText('You answered 2 of 3 questions, 1 left blank.')).toBeInTheDocument();
    expect(screen.getByText('The organizer does not show which answers were correct.')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Questions' });
    const [first, second] = within(list).getAllByRole('listitem') as HTMLElement[];
    expect(first).toHaveTextContent('CO₂');
    expect(first).not.toHaveTextContent('Water');
    expect(screen.queryByRole('img', { name: /correct|No answer/i })).not.toBeInTheDocument();
    expect(second).toHaveTextContent('No answer');
    expect(screen.getByRole('link', { name: 'Start again' })).toBeInTheDocument();
  });

  it('says marks come after the quiz closes, with the chosen answers and no score (hidden)', async () => {
    const done = handedIn({ feedback: 'after_close', marks: 'hidden', score: null });
    save(done);
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    expect(await screen.findByRole('heading', { name: 'Your sheet is handed in.' })).toBeInTheDocument();
    expect(
      screen.getByText('Your marks appear here after the organizer closes the quiz.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Score/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Print this result' })).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Questions' });
    const [first, , third] = within(list).getAllByRole('listitem') as HTMLElement[];
    expect(first).toHaveTextContent('CO₂');
    expect(third).toHaveTextContent('112');
    expect(within(list).queryByRole('img')).not.toBeInTheDocument();
    expect(document.title).toBe('Handed in · Fire safety drill');
    // Kept a week on this device, so the person can come back for the marks.
    await waitFor(() => expect(stored()[0]).toMatchObject({ awaitingMarks: true }));

    await userEvent.click(screen.getByRole('button', { name: 'Delete my sheet' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your sheet?' });
    expect(dialog).toHaveTextContent('the name, every answer and the score. The organizer');
    expect(dialog).not.toHaveTextContent('points');
    expect(dialog).not.toHaveTextContent('print it first');
  });

  it('shows every mark once the organizer has closed the quiz (shown)', async () => {
    const done = handedIn({
      feedback: 'after_close',
      marks: 'shown',
      score: 1,
      questions: sheet().questions.map((q) =>
        q.id === 'q1' ? { ...q, answer: { response: ['o2'], correct: true } } : q,
      ),
    });
    save(done);
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    expect(await screen.findByLabelText('Score 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Correct, 1 point' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'No answer' })).toHaveLength(2);
    expect(screen.getByText('1 of 3 questions correct, 2 left blank.')).toBeInTheDocument();
  });
});

describe('coming back for marks that appear after the quiz closes', () => {
  const awaiting = () =>
    sheet({
      feedback: 'after_close',
      marks: 'hidden',
      score: null,
      finished: true,
      finishedAt: new Date().toISOString(),
      endedBy: 'handed_in',
    });

  it('says on the cover that the marks come later, and shows them once the quiz is closed', async () => {
    const done = awaiting();
    save(done);
    let closed = false;
    const reads = () => calls.filter((call) => call.url.endsWith(`/attempts/${done.id}`)).length;
    const calls = mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, { ...COVER, feedback: 'after_close' }),
      [`GET /api/public/attempts/${done.id}`]: () =>
        json(200, closed ? { ...done, marks: 'shown', score: 2, endedBy: 'handed_in' } : done),
    });
    const router = renderAt('/q/AB3X9K');
    expect(await screen.findByText('Handed in, marks after the quiz closes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See my sheet' })).toHaveAttribute('href', `/a/${done.id}`);
    await waitFor(() => expect(stored()[0]).toMatchObject({ awaitingMarks: true }));

    // The organizer closes the quiz; the person comes back to the cover, which reads the sheet again.
    closed = true;
    await act(() => router.navigate('/'));
    await act(() => router.navigate('/q/AB3X9K'));
    expect(await screen.findByText('You handed in this quiz as Pat: 2 of 3 points.')).toBeInTheDocument();
    expect(reads()).toBe(2);
    // From now on the usual two hours.
    await waitFor(() => expect(stored()[0]?.awaitingMarks).toBeUndefined());
  });

  it('still lets the next person forget it on a shared device', async () => {
    const done = awaiting();
    save(done);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, { ...COVER, feedback: 'after_close' }),
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
    });
    renderAt('/q/AB3X9K');
    await screen.findByText('Handed in, marks after the quiz closes');
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Forget this sheet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Forget the sheet' }));
    expect(window.localStorage.getItem('zduno.attempts')).toBe('[]');
    expect(screen.queryByText(/marks after the quiz closes/)).not.toBeInTheDocument();
  });
});

describe('an older server', () => {
  it('keeps working with a mode this app does not know, and shows no marks', async () => {
    const attempt = sheet({
      questions: sheet().questions.map((q) =>
        q.id === 'q1' ? { ...q, answer: { response: ['o2'], correct: true } } : q,
      ),
    });
    save(attempt);
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () =>
        json(200, { ...attempt, feedback: 'weekly', marks: 'partly' }),
    });
    renderAt(`/a/${attempt.id}`);
    // The first question has an answer, so the sheet goes on at the second one.
    await screen.findByRole('heading', { name: /nothing be left/ });
    await showQuestion(1);
    const first = rowOf(/electrical fire/);
    expect(screen.queryByRole('button', { name: 'Mark answer' })).not.toBeInTheDocument();
    expect(within(first).getByRole('radio', { name: 'CO₂' })).toBeChecked();
    expect(first.querySelector('[data-mark]')).toBeNull();
  });

  it('marks at once when the sheet comes without feedback or marks', async () => {
    const attempt = sheet();
    // What a server from before this contract sends: no feedback, marks or participant ID.
    const old: Partial<Attempt> = { ...attempt };
    delete old.feedback;
    delete old.marks;
    delete old.participantId;
    save(attempt);
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, old),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () =>
        json(200, { questionId: 'q1', correct: true, pointsAwarded: 1, score: 1 }),
    });
    renderAt(`/a/${attempt.id}`);
    const { first } = await rows();
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Mark answer' }));
    expect(await within(first).findByRole('img', { name: 'Correct, 1 point' })).toBeInTheDocument();
  });
});
