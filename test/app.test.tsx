import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Attempt } from '../src/api/quizApi';
import { saveAttempt } from '../src/lib/attempts';
import { API, apiError, json, mockApi } from './api-mock';
import { COVER, renderAt, rowOf, sheet, showQuestion } from './fixtures';

describe('joining', () => {
  it('opens the cover from a code typed with a dash', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, COVER) });
    const router = renderAt('/');
    await userEvent.type(screen.getByLabelText('Quiz code'), 'ab3-x9k');
    await userEvent.click(screen.getByRole('button', { name: 'Open the quiz' }));
    expect(router.state.location.pathname).toBe('/q/AB3X9K');
    expect(await screen.findByRole('heading', { name: 'Fire safety drill' })).toBeInTheDocument();
    expect(screen.getByText('3 min')).toBeInTheDocument();
  });

  it('lets a shared device forget all its sheets', async () => {
    saveAttempt({ attemptId: 'a', token: 'token', code: 'AB3X9K', name: 'Pat' });
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Forget all sheets on this device' }));
    expect(window.localStorage.getItem('zduno.attempts')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('This device no longer keeps any sheets.');
    expect(
      screen.queryByRole('button', { name: 'Forget all sheets on this device' }),
    ).not.toBeInTheDocument();
  });

  it('offers no forgetting when the device keeps no sheets', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Enter the quiz code' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Forget all sheets on this device' }),
    ).not.toBeInTheDocument();
  });

  it('asks for the full code before leaving the page', async () => {
    mockApi({});
    const router = renderAt('/');
    await userEvent.type(screen.getByLabelText('Quiz code'), 'AB3');
    await userEvent.click(screen.getByRole('button', { name: 'Open the quiz' }));
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByText('The code has 6 letters and digits.')).toBeInTheDocument();
  });

  it('explains a closed quiz', async () => {
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => apiError(410, 'quiz_closed', API.quizClosed),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByRole('heading', { name: 'This quiz is closed' })).toBeInTheDocument();
    // The logo link is named by what it shows plus where it goes.
    expect(screen.getByRole('link', { name: /^ZDUNO, ?join a quiz$/ })).toHaveAttribute('href', '/');
  });

  it('starts an attempt with a name and remembers its token', async () => {
    const attempt = sheet();
    const calls = mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      'POST /api/public/quizzes/AB3X9K/attempts': () => json(201, { token: 't'.repeat(43), attempt }),
    });
    const router = renderAt('/q/AB3X9K');
    await userEvent.click(await screen.findByRole('button', { name: 'Start the quiz' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter your name so the organizer can find your result.',
    );
    expect(screen.getByLabelText('Your name')).toHaveFocus();

    await userEvent.type(screen.getByLabelText('Your name'), '  Pat ');
    await userEvent.click(screen.getByRole('button', { name: 'Start the quiz' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/a/${attempt.id}`));
    const start = calls.find((c) => c.method === 'POST');
    expect(await start?.json()).toEqual({ name: 'Pat' });
    expect(JSON.parse(window.localStorage.getItem('zduno.attempts') ?? '[]')[0]).toMatchObject({
      attemptId: attempt.id,
      code: 'AB3X9K',
    });
    expect(await screen.findByRole('heading', { name: /electrical fire/ })).toBeInTheDocument();
  });
});

describe('a quiz with a pass mark', () => {
  it('names the pass mark on the cover', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, { ...COVER, passPercent: 80 }) });
    renderAt('/q/AB3X9K');
    const mark = await screen.findByText('Pass mark');
    expect(mark.nextElementSibling).toHaveTextContent('80%');
  });

  it.each([
    [true, 'Passed', 'The pass mark is 80% of the points.'],
    [false, 'Not passed', 'The pass mark is 80% of the points. You can take the quiz again.'],
  ])('shows the server’s verdict (passed: %s)', async (passed, heading, note) => {
    const done = sheet({
      finished: true,
      endedBy: 'handed_in',
      score: passed ? 3 : 1,
      passPercent: 80,
      passed,
    });
    done.finishedAt = new Date(Date.parse(done.startedAt) + 30_000).toISOString();
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    const again = screen.queryByRole('link', { name: 'Start again' });
    if (passed) expect(again).not.toBeInTheDocument();
    else expect(again).toHaveAttribute('href', '/q/AB3X9K');
  });

  it('does not offer a closed quiz again', async () => {
    const done = sheet({ finished: true, endedBy: 'handed_in', score: 1, passPercent: 80, passed: false });
    done.finishedAt = done.startedAt;
    done.quiz = { ...done.quiz, closed: true };
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    expect(await screen.findByRole('heading', { name: 'Not passed' })).toBeInTheDocument();
    expect(screen.getByText('The pass mark is 80% of the points.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Start again' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Join another quiz' })).toHaveClass('btn-primary');
  });
});

describe('why a sheet ended', () => {
  // Every sheet here ends exactly at its deadline, so only the server's word tells them apart.
  it.each([
    ['handed_in', 'Handed in after 3 min.'],
    ['time_up', 'Time is up.'],
    ['closed', 'The organizer closed the quiz before you handed it in.'],
  ] as const)('says so as the server recorded it (%s)', async (endedBy, line) => {
    const done = sheet({ finished: true, endedBy, score: 1 });
    done.finishedAt = done.deadlineAt;
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    expect(await screen.findByText(line)).toBeInTheDocument();
  });
});

describe('coming back to the cover', () => {
  const save = (attempt: Attempt) =>
    saveAttempt({ attemptId: attempt.id, token: 't'.repeat(43), code: 'AB3X9K', name: 'Pat' });

  it('asks before forgetting the earlier sheet, and keeps it on "Keep it"', async () => {
    const attempt = sheet();
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt('/q/AB3X9K');
    await userEvent.click(await screen.findByRole('button', { name: 'Not you? Forget this sheet' }));
    expect(screen.getByRole('button', { name: 'Forget the sheet' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.getByRole('button', { name: 'Not you? Forget this sheet' })).toHaveFocus();
    expect(screen.getByText('Your sheet is still open')).toBeInTheDocument();
    expect(window.localStorage.getItem('zduno.attempts')).toContain(attempt.id);
  });

  it('names the logo link once', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, COVER) });
    renderAt('/q/AB3X9K');
    expect(await screen.findByRole('link', { name: 'ZDUNO, join another quiz' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('keeps a handed-in sheet on the device for two hours only', async () => {
    const attempt = sheet({ finished: true, finishedAt: new Date().toISOString(), endedBy: 'handed_in' });
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByRole('link', { name: 'See my result' })).toBeInTheDocument();
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem('zduno.attempts') ?? '[]')[0].finishedAt).toEqual(
        expect.any(Number),
      ),
    );
  });

  it('puts continuing an open sheet first', async () => {
    const attempt = sheet({
      questions: sheet().questions.map((q, i) =>
        i === 0 ? { ...q, answer: { response: ['o2'], correct: true } } : q,
      ),
    });
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByText('Your sheet is still open')).toBeInTheDocument();
    expect(screen.getByText(/Pat, 1 of 3 answered, 3 min left\./)).toBeInTheDocument();
    const resume = screen.getByRole('link', { name: 'Open my sheet' });
    expect(resume).toHaveAttribute('href', `/a/${attempt.id}`);
    expect(resume).toHaveClass('btn-primary');
    const again = screen.getByRole('button', { name: 'Start a new sheet' });
    expect(again).toHaveClass('btn-secondary');
    expect(screen.getByText(/the organizer sees both/)).toBeInTheDocument();
  });

  it('sends to the grade of a sheet whose time ran out', async () => {
    // The deadline has passed, but the server's grace period has not closed the sheet yet.
    const now = Date.now();
    const attempt = sheet({
      deadlineAt: new Date(now - 1_000).toISOString(),
      serverTime: new Date(now).toISOString(),
    });
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByText('Your time is up')).toBeInTheDocument();
    expect(
      screen.getByText(/Pat, 0 of 3 answered\. Open the sheet to see your result\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See my result' })).toHaveAttribute('href', `/a/${attempt.id}`);
    expect(screen.getByRole('button', { name: 'Start again' })).toHaveClass('btn-primary');
    expect(screen.queryByText(/the organizer sees both/)).not.toBeInTheDocument();
  });

  it.each([
    ['handed_in', 'You handed in this quiz as Pat: 2 of 3 points.'],
    ['time_up', 'Time ran out on your sheet as Pat: 2 of 3 points.'],
  ] as const)('offers the grade of a sheet already ended (%s)', async (endedBy, line) => {
    const attempt = sheet({
      finished: true,
      finishedAt: new Date().toISOString(),
      endedBy,
      score: 2,
    });
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See my result' })).toHaveAttribute('href', `/a/${attempt.id}`);
    expect(screen.getByRole('button', { name: 'Start again' })).toHaveClass('btn-primary');
  });

  it('lets the next person on a shared device forget the earlier sheet', async () => {
    const attempt = sheet();
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByText('Your sheet is still open')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Forget this sheet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Forget the sheet' }));
    expect(screen.queryByText('Your sheet is still open')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open my sheet' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('zduno.attempts')).toBe('[]');
    expect(screen.getByRole('button', { name: 'Start the quiz' })).toHaveClass('btn-primary');
    expect(screen.getByLabelText('Your name')).toHaveFocus();
  });

  it('offers to forget a finished sheet too', async () => {
    const attempt = sheet({ finished: true, finishedAt: new Date().toISOString(), endedBy: 'handed_in' });
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByRole('link', { name: 'See my result' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Forget this sheet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Forget the sheet' }));
    expect(screen.queryByRole('link', { name: 'See my result' })).not.toBeInTheDocument();
    expect(screen.queryByText(/You handed in this quiz/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start the quiz' })).toBeInTheDocument();
    expect(window.localStorage.getItem('zduno.attempts')).toBe('[]');
  });

  it('forgets a sheet the organizer removed', async () => {
    const attempt = sheet();
    save(attempt);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${attempt.id}`]: () => apiError(404, 'not_found', API.noSheet),
    });
    renderAt('/q/AB3X9K');
    await waitFor(() => expect(window.localStorage.getItem('zduno.attempts')).toBe('[]'));
    expect(screen.getByRole('button', { name: 'Start the quiz' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /my sheet|my result/ })).not.toBeInTheDocument();
  });
});

describe('the answer sheet', () => {
  it('marks an answer, shows the grade, and hands in with blanks after a confirmation', async () => {
    const attempt = sheet();
    saveAttempt({
      attemptId: attempt.id,
      token: 'secret-token-of-this-attempt',
      code: 'AB3X9K',
      name: 'Pat',
    });
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () =>
        json(200, { questionId: 'q1', correct: true, pointsAwarded: 1, score: 1 }),
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        const done = sheet({ finished: true, endedBy: 'handed_in', score: 1 });
        done.finishedAt = new Date(Date.parse(done.startedAt) + 41_000).toISOString();
        done.questions[0]!.answer = { response: ['o2'], correct: true };
        return json(200, done);
      },
    });
    renderAt(`/a/${attempt.id}`);

    const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
    expect(
      screen.getByRole('heading', { level: 1, name: 'Answer sheet: Fire safety drill' }),
    ).toBeInTheDocument();
    const mark = within(first).getByRole('button', { name: 'Mark answer' });
    expect(mark).toBeDisabled();
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await userEvent.click(mark);

    const correct = await within(first).findByRole('img', { name: 'Correct, 1 point' });
    // Mark answer is gone; keyboard focus stays in this question, on its grade.
    expect(correct.closest('[tabindex="-1"]')).toHaveFocus();
    expect(within(first).getByRole('radio', { name: 'CO₂' })).toBeDisabled();
    const answer = calls.find((c) => c.url.endsWith('/answers'))!;
    expect(answer.headers.get('x-attempt-token')).toBe('secret-token-of-this-attempt');
    expect(await answer.json()).toEqual({ questionId: 'q1', response: ['o2'] });
    expect(screen.getByText('1 of 3')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    expect(screen.getByText(/2 questions are still blank/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hand in anyway' }));

    expect(await screen.findByLabelText('Score 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Few answers correct' })).toBeInTheDocument();
    expect(screen.getByText('Handed in after 41 s.')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'No answer' })).toHaveLength(2);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Your result: Fire safety drill' }),
    ).toBeInTheDocument();
  });

  it('warns about a choice that was made but never marked', async () => {
    const attempt = sheet();
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
    });
    renderAt(`/a/${attempt.id}`);

    await screen.findByRole('heading', { name: /electrical fire/ });
    const second = rowOf(/nothing be left/);
    const third = rowOf(/Emergency number/);
    await showQuestion(2);
    await userEvent.click(within(second).getByRole('checkbox', { name: 'Fire doors' }));
    await showQuestion(3);
    await userEvent.type(within(third).getByRole('textbox', { name: 'Your answer' }), '112');

    // Leaving the page would lose them: the browser asks first.
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    expect(
      screen.getByText(
        '2 chosen answers are not marked yet. Handing in marks them too. One more question is blank.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 chosen answers are not marked yet.');
    expect(screen.getByRole('button', { name: 'Keep answering' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Show the first unmarked answer' }));
    expect(within(second).getByRole('button', { name: 'Mark answer' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Hand in the sheet' })).toBeInTheDocument();
    expect(calls.some((call) => call.url.endsWith('/finish'))).toBe(false);

    // Clearing a choice takes it off the list.
    await userEvent.click(within(second).getByRole('checkbox', { name: 'Fire doors' }));
    await showQuestion(3);
    await userEvent.clear(within(third).getByRole('textbox', { name: 'Your answer' }));
    const calm = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(calm);
    expect(calm.defaultPrevented).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    expect(screen.getByText(/3 questions are still blank/)).toBeInTheDocument();
  });

  it('keeps the sheet on screen when the connection drops while marking', async () => {
    const attempt = sheet();
    saveAttempt({
      attemptId: attempt.id,
      token: 'secret-token-of-this-attempt',
      code: 'AB3X9K',
      name: 'Pat',
    });
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    renderAt(`/a/${attempt.id}`);

    const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Mark answer' }));

    expect(await within(first).findByRole('alert')).toHaveTextContent('No connection to ZDUNO');
    // The choice is kept, so pressing Mark answer again is enough once the network is back;
    // focus is already on that button.
    expect(within(first).getByRole('button', { name: 'Mark answer' })).toHaveFocus();
    expect(within(first).getByRole('radio', { name: 'CO₂' })).toBeChecked();
    expect(screen.queryByRole('heading', { name: 'Could not load your sheet' })).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(1);
  });

  it('says when the device is offline', async () => {
    const attempt = sheet();
    saveAttempt({
      attemptId: attempt.id,
      token: 'secret-token-of-this-attempt',
      code: 'AB3X9K',
      name: 'Pat',
    });
    mockApi({ [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt) });
    renderAt(`/a/${attempt.id}`);
    await screen.findByRole('heading', { name: /electrical fire/ });

    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    online.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument();
    online.mockRestore();
  });

  it('offers to try again when the sheet cannot be loaded', async () => {
    const attempt = sheet();
    saveAttempt({
      attemptId: attempt.id,
      token: 'secret-token-of-this-attempt',
      code: 'AB3X9K',
      name: 'Pat',
    });
    let reachable = false;
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => {
        if (!reachable) throw new TypeError('Failed to fetch');
        return json(200, attempt);
      },
    });
    renderAt(`/a/${attempt.id}`);

    expect(await screen.findByRole('heading', { name: 'Could not load your sheet' })).toBeInTheDocument();
    reachable = true;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: /electrical fire/ })).toBeInTheDocument();
  });

  it('refuses to open a sheet this browser did not start', async () => {
    mockApi({});
    renderAt('/a/22222222-2222-4222-8222-222222222222');
    expect(
      await screen.findByRole('heading', { name: 'This sheet is not on this device' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Enter the quiz code again to start a new sheet\./)).toBeInTheDocument();
  });

  it('forgets a sheet the server no longer has', async () => {
    const attempt = sheet();
    saveAttempt({ attemptId: attempt.id, token: 'stale-token', code: 'AB3X9K', name: 'Pat' });
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => apiError(404, 'not_found', API.noSheet),
    });
    renderAt(`/a/${attempt.id}`);
    expect(
      await screen.findByRole('heading', { name: 'This sheet is no longer available' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(window.localStorage.getItem('zduno.attempts')).toBe('[]'));
  });

  it('says the sheet is gone when handing in a sheet the organizer removed', async () => {
    const attempt = sheet({
      questions: sheet().questions.map((question) => ({
        ...question,
        answer: { response: ['o1'], correct: false },
      })),
    });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    let removed = false;
    const missing = () => apiError(404, 'not_found', API.noSheet);
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => (removed ? missing() : json(200, attempt)),
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        removed = true;
        return missing();
      },
    });
    renderAt(`/a/${attempt.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Hand in the sheet' }));
    expect(
      await screen.findByRole('heading', { name: 'This sheet is no longer available' }),
    ).toBeInTheDocument();
  });

  it('checks each sheet on its own when moving between sheets in one tab', async () => {
    const mine = sheet();
    saveAttempt({ attemptId: mine.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${mine.id}`]: () => json(200, mine) });
    const router = renderAt(`/a/${mine.id}`);
    expect(await screen.findByRole('heading', { name: /electrical fire/ })).toBeInTheDocument();

    await act(() => router.navigate('/a/22222222-2222-4222-8222-222222222222'));
    expect(
      await screen.findByRole('heading', { name: 'This sheet is not on this device' }),
    ).toBeInTheDocument();
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('heading', { name: /electrical fire/ })).toBeInTheDocument();
  });

  it('hands the sheet in when time runs out', async () => {
    const attempt = sheet({ deadlineAt: new Date(Date.now() - 1000).toISOString() });
    saveAttempt({
      attemptId: attempt.id,
      token: 'secret-token-of-this-attempt',
      code: 'AB3X9K',
      name: 'Pat',
    });
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/finish`]: () =>
        json(200, { ...attempt, finished: true, finishedAt: attempt.deadlineAt, endedBy: 'time_up' }),
    });
    renderAt(`/a/${attempt.id}`);
    expect(await screen.findByText('Time is up.')).toBeInTheDocument();
    expect(calls.filter((c) => c.url.endsWith('/finish'))).toHaveLength(1);
  });

  it('closes the questions at 0:00 and keeps trying to hand in until it works', async () => {
    const attempt = sheet({ deadlineAt: new Date(Date.now() - 1000).toISOString() });
    saveAttempt({
      attemptId: attempt.id,
      token: 'secret-token-of-this-attempt',
      code: 'AB3X9K',
      name: 'Pat',
    });
    let tries = 0;
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        tries += 1;
        return tries === 1
          ? apiError(500, 'internal_error', API.serverError)
          : json(200, { ...attempt, finished: true, finishedAt: attempt.deadlineAt, endedBy: 'time_up' });
      },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt(`/a/${attempt.id}`);
    expect(await screen.findByText(API.serverError)).toBeInTheDocument();
    // Answers would be refused now, so none is offered while the hand-in is retried.
    expect(screen.queryByRole('button', { name: 'Mark answer' })).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(await screen.findByText('Time is up.')).toBeInTheDocument();
    expect(calls.filter((c) => c.url.endsWith('/finish'))).toHaveLength(2);
  });

  it('moves focus to the result when the sheet is handed in during the visit', async () => {
    const attempt = sheet({
      questions: sheet().questions.map((q) => ({ ...q, answer: { response: ['o1'], correct: false } })),
    });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/finish`]: () =>
        json(200, { ...attempt, finished: true, finishedAt: attempt.deadlineAt, endedBy: 'handed_in' }),
    });
    renderAt(`/a/${attempt.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Hand in the sheet' }));
    await screen.findByText('Handed in', { selector: 'span' });
    await waitFor(() => expect(document.getElementById('result-title')).toHaveFocus());
  });

  it('does not take focus when an already finished sheet is opened', async () => {
    const done = sheet({ finished: true, endedBy: 'handed_in', finishedAt: new Date().toISOString() });
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    await screen.findByText('Handed in', { selector: 'span' });
    expect(document.getElementById('result-title')).not.toHaveFocus();
  });

  it.each([
    ['time_up', 'Time is up'],
    ['closed', 'Quiz closed'],
    ['handed_in', 'Handed in'],
  ] as const)('names in the header why the sheet ended (%s)', async (endedBy, label) => {
    const done = sheet({ finished: true, endedBy, finishedAt: new Date().toISOString() });
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);
    expect(await screen.findByText(label, { selector: 'header span' })).toBeInTheDocument();
  });

  it.each([
    [403, 'forbidden', API.forbidden],
    [410, 'quiz_closed', API.closedWhileAnswering],
  ])(
    're-reads the sheet instead of retrying when the hand-in is refused (%s)',
    async (status, code, message) => {
      const attempt = sheet({ deadlineAt: new Date(Date.now() - 1000).toISOString() });
      saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
      let reads = 0;
      const calls = mockApi({
        [`GET /api/public/attempts/${attempt.id}`]: () => {
          reads += 1;
          return json(200, attempt);
        },
        [`POST /api/public/attempts/${attempt.id}/finish`]: () => apiError(status, code, message),
      });
      vi.useFakeTimers({ shouldAdvanceTime: true });
      renderAt(`/a/${attempt.id}`);
      await waitFor(() => expect(reads).toBe(2));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(12_000);
      });
      expect(calls.filter((c) => c.url.endsWith('/finish'))).toHaveLength(1);
    },
  );

  it('puts focus on "No answer" when marking fails after time ran out', async () => {
    const attempt = sheet({ deadlineAt: new Date(Date.now() + 1500).toISOString() });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({
      // The server's clock moves on: a re-read after 0:00 still says the time is up.
      [`GET /api/public/attempts/${attempt.id}`]: () =>
        json(200, { ...attempt, serverTime: new Date().toISOString() }),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async () => {
        await new Promise((resolve) => setTimeout(resolve, 2200));
        return apiError(409, 'time_up', API.timeUp);
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () =>
        apiError(500, 'internal_error', API.serverError),
    });
    renderAt(`/a/${attempt.id}`);
    const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Mark answer' }));
    await within(first).findByRole('alert', undefined, { timeout: 4000 });
    expect(within(first).queryByRole('button', { name: 'Mark answer' })).not.toBeInTheDocument();
    expect(within(first).getByText('No answer').closest('[tabindex="-1"]')).toHaveFocus();
  });
});

describe('the cover of a closed quiz and of changing codes', () => {
  const closed = () => apiError(410, 'quiz_closed', API.quizClosed);

  it('still offers the result of a finished sheet from this device', async () => {
    const done = sheet({ finished: true, endedBy: 'closed', finishedAt: new Date().toISOString() });
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({
      'GET /api/public/quizzes/AB3X9K': closed,
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByRole('link', { name: 'See my result' })).toHaveAttribute(
      'href',
      `/a/${done.id}`,
    );
  });

  it('offers no result link without a finished sheet', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': closed });
    renderAt('/q/AB3X9K');
    await screen.findByRole('heading', { name: 'This quiz is closed' });
    expect(screen.queryByRole('link', { name: 'See my result' })).not.toBeInTheDocument();
  });

  it('shows a new quiz without the old quiz’s sheet when the code changes', async () => {
    const done = sheet({ finished: true, endedBy: 'handed_in', finishedAt: new Date().toISOString() });
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      'GET /api/public/quizzes/ZZZ999': () => json(200, { ...COVER, code: 'ZZZ999', title: 'Other quiz' }),
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
    });
    const router = renderAt('/q/AB3X9K');
    expect(await screen.findByRole('link', { name: 'See my result' })).toBeInTheDocument();
    await act(() => router.navigate('/q/ZZZ999'));
    expect(await screen.findByRole('heading', { name: 'Other quiz' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'See my result' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start the quiz' })).toBeInTheDocument();
  });

  it('says the quiz closed before the sheet was handed in', async () => {
    const done = sheet({ finished: true, endedBy: 'closed', score: 2, finishedAt: new Date().toISOString() });
    saveAttempt({ attemptId: done.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
    });
    renderAt('/q/AB3X9K');
    expect(
      await screen.findByText('The quiz closed before you handed in your sheet as Pat: 2 of 3 points.'),
    ).toBeInTheDocument();
  });
});

describe('company colours', () => {
  const html = document.documentElement;

  it('prints the cover in the company’s ink and drops it on the join page', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, { ...COVER, theme: 'ink' }) });
    renderAt('/q/AB3X9K');
    await screen.findByRole('heading', { name: 'Fire safety drill' });
    expect(html).toHaveAttribute('data-theme', 'ink');
    await userEvent.click(screen.getByRole('link', { name: /^ZDUNO, ?join another quiz$/ }));
    expect(await screen.findByRole('heading', { name: 'Enter the quiz code' })).toBeInTheDocument();
    expect(html).not.toHaveAttribute('data-theme');
  });

  it('prints the sheet in the company’s ink and drops it when the sheet is closed', async () => {
    const attempt = sheet({ quiz: { ...sheet().quiz, theme: 'teal' } });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt) });
    renderAt(`/a/${attempt.id}`);
    await screen.findByRole('heading', { name: /electrical fire/ });
    expect(html).toHaveAttribute('data-theme', 'teal');
    cleanup();
    expect(html).not.toHaveAttribute('data-theme');
  });

  it.each([
    ['the default ink', { ...COVER, theme: 'form' }],
    ['an older server without a theme', { ...COVER, theme: undefined }],
    ['an ink this app does not know', { ...COVER, theme: 'gold' }],
  ])('keeps the default yellow for %s', async (_case, cover) => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, cover) });
    renderAt('/q/AB3X9K');
    await screen.findByRole('heading', { name: 'Fire safety drill' });
    expect(html).not.toHaveAttribute('data-theme');
  });
});

describe('long names on a narrow phone', () => {
  it('wraps the company and participant names instead of cutting them off', async () => {
    const company = 'Northern Regional Hospital Trust, Department of Emergency Medicine';
    const attempt = sheet({
      participantName: 'Maria-Fernanda Rodríguez de la Cruz',
      quiz: { ...sheet().quiz, companyName: company },
    });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Maria' });
    mockApi({ [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt) });
    renderAt(`/a/${attempt.id}`);
    await screen.findByRole('heading', { name: /electrical fire/ });
    for (const text of [company, 'Maria-Fernanda Rodríguez de la Cruz']) {
      const element = screen.getByText(text);
      expect(element).not.toHaveClass('truncate');
      expect(element).toHaveClass('break-words', 'line-clamp-2');
    }
  });
});

describe('moving between questions', () => {
  it('shows one question at a time and keeps a choice that is not marked yet', async () => {
    const attempt = sheet();
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () =>
        json(200, { questionId: 'q1', correct: false, pointsAwarded: 0, score: 0 }),
    });
    renderAt(`/a/${attempt.id}`);
    await screen.findByRole('heading', { name: /electrical fire/ });
    expect(screen.queryByRole('heading', { name: /nothing be left/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Question 1, blank' })).toHaveAttribute('aria-current', 'step');

    await showQuestion(2);
    expect(screen.getByRole('heading', { name: /nothing be left/ })).toHaveFocus();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Fire doors' }));
    await showQuestion(1);
    expect(screen.getByRole('button', { name: 'Question 2, not marked yet' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Water' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark answer' }));
    expect(await screen.findByRole('img', { name: 'Not correct, 0 points' })).toBeInTheDocument();
    // The mark says the answer was wrong, not which one was right.
    expect(screen.getByRole('radio', { name: 'CO₂' }).closest('label')).not.toHaveAttribute('data-mark');
    expect(screen.getByRole('button', { name: 'Question 1, marked' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next question' }));
    expect(screen.getByRole('checkbox', { name: 'Fire doors' })).toBeChecked();
  });

  it('goes on at the first question without an answer when the sheet is opened again', async () => {
    const attempt = sheet({
      questions: sheet().questions.map((q, i) =>
        i === 0 ? { ...q, answer: { response: ['o2'], correct: true } } : q,
      ),
    });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    mockApi({ [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt) });
    renderAt(`/a/${attempt.id}`);
    expect(await screen.findByRole('heading', { name: /nothing be left/ })).toBeInTheDocument();
  });
});

describe('handing in chosen answers that were not marked', () => {
  const finished = (attempt: Attempt) =>
    json(200, {
      ...attempt,
      finished: true,
      finishedAt: new Date().toISOString(),
      endedBy: 'handed_in',
      score: 2,
      questions: attempt.questions.map((q) => ({
        ...q,
        answer: { response: ['x'], correct: q.id !== 'q2' },
      })),
    });

  async function chooseAll() {
    const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
    const second = rowOf(/nothing be left/);
    const third = rowOf(/Emergency number/);
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await showQuestion(2);
    await userEvent.click(within(second).getByRole('checkbox', { name: 'Fire doors' }));
    await showQuestion(3);
    await userEvent.type(within(third).getByRole('textbox', { name: 'Your answer' }), ' 112 ');
    return { first, second, third };
  }

  it('marks them first, then hands in the sheet', async () => {
    const attempt = sheet();
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    const order: string[] = [];
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as { questionId: string; response: string[] };
        order.push(`answer ${body.questionId} ${body.response.join(',')}`);
        // Recorded on an earlier try whose reply was lost: counts as marked.
        if (body.questionId === 'q3') return apiError(409, 'already_answered', API.alreadyMarked);
        return json(200, { questionId: body.questionId, correct: true, pointsAwarded: 1, score: 1 });
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        order.push('finish');
        return finished(attempt);
      },
    });
    renderAt(`/a/${attempt.id}`);
    await chooseAll();

    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    expect(
      screen.getByText('3 chosen answers are not marked yet. Handing in marks them too.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hand in anyway' }));

    expect(await screen.findByLabelText('Score 2 of 3')).toBeInTheDocument();
    // Each grade is read with its points.
    expect(screen.getAllByRole('img', { name: 'Correct, 1 point' })).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'Not correct, 0 points' })).toBeInTheDocument();
    expect(order).toHaveLength(4);
    expect(order.slice(0, 3).sort()).toEqual(['answer q1 o2', 'answer q2 o2', 'answer q3 112']);
    expect(order[3]).toBe('finish');
  });

  it('keeps the sheet open and shows the error at the question when a mark is refused', async () => {
    const attempt = sheet();
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async (request) => {
        const body = (await request.json()) as { questionId: string };
        if (body.questionId === 'q2') return apiError(400, 'invalid_response', API.notAnOption);
        return json(200, { questionId: body.questionId, correct: true, pointsAwarded: 1, score: 1 });
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => finished(attempt),
    });
    renderAt(`/a/${attempt.id}`);
    const { second } = await chooseAll();

    await userEvent.click(screen.getByRole('button', { name: 'Hand in the sheet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hand in anyway' }));

    expect(await within(second).findByRole('alert')).toHaveTextContent(API.notAnOption);
    expect(within(second).getByRole('button', { name: 'Mark answer' })).toHaveFocus();
    expect(screen.getByText(/the sheet is not handed in yet/)).toBeInTheDocument();
    expect(calls.some((call) => call.url.endsWith('/finish'))).toBe(false);
    expect(screen.getByRole('button', { name: 'Hand in the sheet' })).toBeEnabled();
  });
});

describe('marks that cross the network', () => {
  it('treats a mark already recorded (its reply lost) as marked and re-reads the sheet', async () => {
    const attempt = sheet();
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    let recorded = false;
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () =>
        json(
          200,
          recorded
            ? {
                ...attempt,
                score: 1,
                questions: attempt.questions.map((q) =>
                  q.id === 'q1' ? { ...q, answer: { response: ['o2'], correct: true } } : q,
                ),
              }
            : attempt,
        ),
      [`POST /api/public/attempts/${attempt.id}/answers`]: () => {
        recorded = true;
        return apiError(409, 'already_answered', API.alreadyMarked);
      },
    });
    renderAt(`/a/${attempt.id}`);
    const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Mark answer' }));

    expect(await within(first).findByRole('img', { name: 'Correct, 1 point' })).toBeInTheDocument();
    expect(within(first).queryByRole('alert')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('waits for a mark on its way before handing in at 0:00', async () => {
    const attempt = sheet({ deadlineAt: new Date(Date.now() + 1500).toISOString() });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    let answerSettled = false;
    let finishedAfterAnswer: boolean | undefined;
    mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/answers`]: async () => {
        await new Promise((resolve) => setTimeout(resolve, 2200));
        answerSettled = true;
        return json(200, { questionId: 'q1', correct: true, pointsAwarded: 1, score: 1 });
      },
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        finishedAfterAnswer ??= answerSettled;
        return json(200, {
          ...attempt,
          finished: true,
          finishedAt: attempt.deadlineAt,
          endedBy: 'time_up',
          score: 1,
          questions: attempt.questions.map((q) =>
            q.id === 'q1' ? { ...q, answer: { response: ['o2'], correct: true } } : q,
          ),
        });
      },
    });
    renderAt(`/a/${attempt.id}`);
    const first = (await screen.findByRole('heading', { name: /electrical fire/ })).closest('li')!;
    await userEvent.click(within(first).getByRole('radio', { name: 'CO₂' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Mark answer' }));
    expect(await screen.findByText('Time is up.', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(finishedAfterAnswer).toBe(true);
    expect(screen.getByLabelText('Score 1 of 3')).toBeInTheDocument();
  });

  it.each([
    [408, 'bad_request', API.unreadable],
    [429, 'too_many_requests', API.tooManyPerSheet(5)],
  ])('tries the hand-in at 0:00 again after %s', async (status, code, message) => {
    const attempt = sheet({ deadlineAt: new Date(Date.now() - 1000).toISOString() });
    saveAttempt({ attemptId: attempt.id, token: 'token', code: 'AB3X9K', name: 'Pat' });
    let tries = 0;
    const calls = mockApi({
      [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt),
      [`POST /api/public/attempts/${attempt.id}/finish`]: () => {
        tries += 1;
        return tries === 1
          ? apiError(status, code, message)
          : json(200, { ...attempt, finished: true, finishedAt: attempt.deadlineAt, endedBy: 'time_up' });
      },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt(`/a/${attempt.id}`);
    await waitFor(() => expect(tries).toBe(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(await screen.findByText('Time is up.')).toBeInTheDocument();
    expect(calls.filter((c) => c.url.endsWith('/finish'))).toHaveLength(2);
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(1);
  });
});

describe('a cover that could not be opened', () => {
  it('offers to try again after a network error', async () => {
    let reachable = false;
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => {
        if (!reachable) throw new TypeError('Failed to fetch');
        return json(200, COVER);
      },
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByRole('heading', { name: 'Could not open the quiz' })).toBeInTheDocument();
    expect(screen.getByText(/No connection to ZDUNO/)).toBeInTheDocument();
    reachable = true;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: COVER.title })).toBeInTheDocument();
  });

  it('says to wait after too many tries', async () => {
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => apiError(429, 'too_many_requests', API.tooManyPerAddress),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByRole('heading', { name: 'Too many tries in a row' })).toBeInTheDocument();
    // The server's words say how long to wait.
    expect(screen.getByText(API.tooManyPerAddress)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('starts one sheet when the name is sent twice in a row', async () => {
    const attempt = sheet();
    const calls = mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      'POST /api/public/quizzes/AB3X9K/attempts': async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return json(201, { token: 't'.repeat(43), attempt });
      },
    });
    const router = renderAt('/q/AB3X9K');
    await userEvent.type(await screen.findByLabelText('Your name'), 'Pat');
    const form = screen.getByLabelText('Your name').closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/a/${attempt.id}`));
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });
});
