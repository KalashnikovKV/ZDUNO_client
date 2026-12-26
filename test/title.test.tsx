import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Attempt } from '../src/api/quizApi';
import { saveAttempt } from '../src/lib/attempts';
import { tabTimeLeft } from '../src/lib/time';
import { useDocumentTitle } from '../src/lib/title';
import { routes } from '../src/routes';
import { makeStore } from '../src/store';
import { json, mockApi } from './api-mock';

const COVER = {
  code: 'AB3X9K',
  title: 'Fire safety drill',
  description: '',
  companyName: 'Acme',
  questionCount: 1,
  maxScore: 1,
  timeLimitSeconds: 180,
  passPercent: null,
  theme: 'form',
};

function sheet(overrides: Partial<Attempt> = {}): Attempt {
  const now = Date.now();
  return {
    id: '11111111-1111-4111-8111-111111111111',
    participantName: 'Pat',
    participantId: null,
    quiz: { title: COVER.title, companyName: 'Acme', code: COVER.code, theme: 'form' },
    startedAt: new Date(now).toISOString(),
    deadlineAt: new Date(now + 180_000).toISOString(),
    serverTime: new Date(now).toISOString(),
    receivedAt: now,
    finished: false,
    finishedAt: null,
    endedBy: null,
    feedback: 'instant',
    marks: 'shown',
    score: 0,
    maxScore: 1,
    passPercent: null,
    passed: null,
    questions: [],
    ...overrides,
  };
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Provider store={makeStore()}>
      <RouterProvider router={router} />
    </Provider>,
  );
}

describe('useDocumentTitle', () => {
  it('sets the title and puts the previous one back on unmount', () => {
    document.title = 'Before';
    const { unmount, rerender } = renderHook(({ t }) => useDocumentTitle(t), {
      initialProps: { t: 'One · ZDUNO' as string | undefined },
    });
    expect(document.title).toBe('One · ZDUNO');
    rerender({ t: 'Two · ZDUNO' });
    expect(document.title).toBe('Two · ZDUNO');
    rerender({ t: undefined });
    expect(document.title).toBe('Before');
    unmount();
    expect(document.title).toBe('Before');
  });
});

describe('tabTimeLeft', () => {
  it('counts minutes, then steps of 10 seconds in the last minute', () => {
    expect(tabTimeLeft(180)).toBe('3 min');
    expect(tabTimeLeft(121)).toBe('3 min');
    expect(tabTimeLeft(120)).toBe('2 min');
    expect(tabTimeLeft(61)).toBe('2 min');
    expect(tabTimeLeft(60)).toBe('60 s');
    expect(tabTimeLeft(51)).toBe('60 s');
    expect(tabTimeLeft(50)).toBe('50 s');
    expect(tabTimeLeft(1)).toBe('10 s');
    expect(tabTimeLeft(0)).toBe('0 s');
  });
});

describe('tab titles', () => {
  it('names the join page', () => {
    mockApi({});
    renderAt('/');
    expect(document.title).toBe('Enter the code · ZDUNO');
  });

  it('names the cover after the quiz', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, COVER) });
    renderAt('/q/AB3X9K');
    await waitFor(() => expect(document.title).toBe('Fire safety drill · ZDUNO'));
  });

  it('shows the time left on a sheet and the result after hand-in', async () => {
    for (const [attempt, expected] of [
      [sheet(), '3 min left · Fire safety drill'],
      [sheet({ finished: true, endedBy: 'handed_in' }), 'Your result · Fire safety drill'],
    ] as const) {
      saveAttempt({ attemptId: attempt.id, token: 'secret-token', code: 'AB3X9K', name: 'Pat' });
      mockApi({ [`GET /api/public/attempts/${attempt.id}`]: () => json(200, attempt) });
      renderAt(`/a/${attempt.id}`);
      await waitFor(() => expect(document.title).toBe(expected));
      document.body.innerHTML = '';
    }
  });
});

describe('focus after navigation', () => {
  it('moves focus to the main heading on a new page, not on the first load', async () => {
    mockApi({ 'GET /api/public/quizzes/AB3X9K': () => json(200, COVER) });
    const router = createMemoryRouter(routes, { initialEntries: ['/'] });
    render(
      <Provider store={makeStore()}>
        <RouterProvider router={router} />
      </Provider>,
    );
    const first = screen.getByRole('heading', { level: 1, name: 'Enter the quiz code' });
    expect(first).not.toHaveFocus();
    await act(() => router.navigate('/q/AB3X9K'));
    const heading = await screen.findByRole('heading', { level: 1, name: 'Fire safety drill' });
    await waitFor(() => expect(heading).toHaveFocus());
  });
});
