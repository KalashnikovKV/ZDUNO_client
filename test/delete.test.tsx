import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Attempt } from '../src/api/quizApi';
import { saveAttempt } from '../src/lib/attempts';
import { API, apiError, json, mockApi } from './api-mock';
import { COVER, renderAt, sheet } from './fixtures';

const TOKEN = 'secret-token-of-this-attempt';

function handedIn(overrides: Partial<Attempt> = {}): Attempt {
  return sheet({
    finished: true,
    finishedAt: new Date().toISOString(),
    endedBy: 'handed_in',
    score: 2,
    ...overrides,
  });
}

const save = (attempt: Attempt) =>
  saveAttempt({ attemptId: attempt.id, token: TOKEN, code: 'AB3X9K', name: 'Pat' });

const stored = () => window.localStorage.getItem('zduno.attempts') ?? '[]';

describe('deleting my sheet from the result', () => {
  it('asks in a dialog that says what goes, and keeps the sheet on "Keep my sheet"', async () => {
    const done = handedIn();
    save(done);
    const calls = mockApi({ [`GET /api/public/attempts/${done.id}`]: () => json(200, done) });
    renderAt(`/a/${done.id}`);

    const open = await screen.findByRole('button', { name: 'Delete my sheet' });
    await userEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Delete your sheet?' });
    expect(dialog).toHaveTextContent('ZDUNO erases the sheet of Pat: the name, every answer and the score');
    expect(dialog).toHaveTextContent('(2 of 3 points)');
    expect(dialog).toHaveTextContent('The organizer no longer sees it in the results');
    expect(dialog).toHaveTextContent('This cannot be undone.');
    expect(dialog).toHaveTextContent('To keep your result, print it first.');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep my sheet' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    expect(stored()).toContain(done.id);
  });

  it('erases the sheet with its token, forgets it here and says it is deleted', async () => {
    const done = handedIn();
    save(done);
    const calls = mockApi({
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
      [`DELETE /api/public/attempts/${done.id}`]: () => new Response(null, { status: 204 }),
    });
    renderAt(`/a/${done.id}`);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete my sheet' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your sheet?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my sheet' }));

    const title = await screen.findByRole('heading', { level: 1, name: 'Your sheet is deleted' });
    expect(title).toHaveFocus();
    expect(screen.getByText(/The organizer no longer sees this sheet/)).toBeInTheDocument();
    expect(document.title).toBe('Sheet deleted · ZDUNO');
    const removal = calls.find((call) => call.method === 'DELETE')!;
    expect(removal.headers.get('x-attempt-token')).toBe(TOKEN);
    await waitFor(() => expect(stored()).toBe('[]'));
    // Without its token the sheet is not read again: that would count as a wrong token.
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(1);
  });

  it('treats a sheet the server no longer has (404) as gone, and forgets it too', async () => {
    const done = handedIn();
    save(done);
    mockApi({
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
      [`DELETE /api/public/attempts/${done.id}`]: () => apiError(404, 'not_found', API.noSheet),
    });
    renderAt(`/a/${done.id}`);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete my sheet' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your sheet?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my sheet' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This sheet is no longer on ZDUNO' }),
    ).toHaveFocus();
    expect(screen.getByText(/There was nothing left to delete/)).toBeInTheDocument();
    await waitFor(() => expect(stored()).toBe('[]'));
  });

  it('keeps the dialog and the sheet after a 429, and deletes on the next try', async () => {
    const done = handedIn();
    save(done);
    let tries = 0;
    mockApi({
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
      [`DELETE /api/public/attempts/${done.id}`]: () => {
        tries += 1;
        return tries === 1
          ? apiError(429, 'too_many_requests', API.tooManyPerSheet(12))
          : new Response(null, { status: 204 });
      },
    });
    renderAt(`/a/${done.id}`);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete my sheet' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your sheet?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my sheet' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      `${API.tooManyPerSheet(12)} Nothing was deleted yet.`,
    );
    expect(dialog).toHaveAttribute('open');
    expect(stored()).toContain(done.id);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my sheet' }));
    expect(await screen.findByRole('heading', { name: 'Your sheet is deleted' })).toBeInTheDocument();
  });

  it('is not offered while the sheet is still open', async () => {
    const open = sheet();
    save(open);
    mockApi({ [`GET /api/public/attempts/${open.id}`]: () => json(200, open) });
    renderAt(`/a/${open.id}`);
    await screen.findByRole('heading', { name: /electrical fire/ });
    expect(screen.queryByRole('button', { name: 'Delete my sheet' })).not.toBeInTheDocument();
  });
});

describe('deleting my sheet from the cover', () => {
  it('erases a handed-in sheet and says so where it was', async () => {
    const done = handedIn();
    save(done);
    const calls = mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${done.id}`]: () => json(200, done),
      [`DELETE /api/public/attempts/${done.id}`]: () => new Response(null, { status: 204 }),
    });
    renderAt('/q/AB3X9K');

    expect(await screen.findByText('You handed in this quiz as Pat: 2 of 3 points.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete my sheet' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your sheet?' });
    expect(dialog).not.toHaveTextContent('print it first');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my sheet' }));

    const note = await screen.findByRole('status');
    expect(note).toHaveTextContent('Your sheet is deleted.');
    expect(note).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'See my result' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start the quiz' })).toBeInTheDocument();
    await waitFor(() => expect(stored()).toBe('[]'));
    expect(calls.filter((call) => call.url.endsWith(`/attempts/${done.id}`))).toHaveLength(2);
  });

  it('offers only forgetting for a sheet that is still open', async () => {
    const open = sheet();
    save(open);
    mockApi({
      'GET /api/public/quizzes/AB3X9K': () => json(200, COVER),
      [`GET /api/public/attempts/${open.id}`]: () => json(200, open),
    });
    renderAt('/q/AB3X9K');
    expect(await screen.findByText('Your sheet is still open')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not you? Forget this sheet' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete my sheet' })).not.toBeInTheDocument();
  });
});
