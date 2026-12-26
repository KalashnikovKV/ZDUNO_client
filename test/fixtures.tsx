import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { Attempt, Feedback, Theme } from '../src/api/quizApi';
import { routes } from '../src/routes';
import { makeStore } from '../src/store';

/** A quiz cover and an answer sheet as the API sends them, shared by the scenario tests. */
export const COVER = {
  code: 'AB3X9K',
  title: 'Fire safety drill',
  description: 'What to do when the alarm goes off.',
  companyName: 'Acme',
  questionCount: 3,
  maxScore: 3,
  timeLimitSeconds: 180,
  passPercent: null as number | null,
  theme: 'form' as Theme,
  feedback: 'instant' as Feedback,
  participantIdLabel: null as string | null,
};

export function sheet(overrides: Partial<Attempt> = {}): Attempt {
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
    maxScore: 3,
    passPercent: null,
    passed: null,
    questions: [
      {
        id: 'q1',
        position: 0,
        type: 'single',
        prompt: 'Which extinguisher is safe on an electrical fire?',
        points: 1,
        options: [
          { id: 'o1', text: 'Water' },
          { id: 'o2', text: 'CO₂' },
        ],
        answer: null,
      },
      {
        id: 'q2',
        position: 1,
        type: 'multiple',
        prompt: 'Where must nothing be left?',
        points: 1,
        options: [
          { id: 'o1', text: 'Escape routes' },
          { id: 'o2', text: 'Fire doors' },
          { id: 'o3', text: 'Your locker' },
        ],
        answer: null,
      },
      {
        id: 'q3',
        position: 2,
        type: 'text',
        prompt: 'Emergency number in the EU?',
        points: 1,
        options: [],
        answer: null,
      },
    ],
    ...overrides,
  };
}

export function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Provider store={makeStore()}>
      <RouterProvider router={router} />
    </Provider>,
  );
  return router;
}

/** The row of a question, on screen or not: every question stays mounted, one is shown. */
export const rowOf = (prompt: RegExp) =>
  screen.getByRole('heading', { name: prompt, hidden: true }).closest('li')!;

/** Shows a question through its numbered bubble. */
export const showQuestion = (number: number) =>
  userEvent.click(screen.getByRole('button', { name: new RegExp(`^Question ${number}(,|$)`) }));
