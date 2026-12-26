import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Attempt } from '../src/api/quizApi';
import { ResultBlock } from '../src/components/ResultBlock';

function done(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    participantName: 'Pat Jones',
    participantId: null,
    quiz: { title: 'Fire safety drill', companyName: 'Acme', code: 'AB3X9K', theme: 'form' },
    startedAt: '2026-12-24T10:00:00.000Z',
    deadlineAt: '2026-12-24T10:03:00.000Z',
    serverTime: '2026-12-24T10:00:00.000Z',
    receivedAt: 0,
    finished: true,
    finishedAt: '2026-12-24T10:00:30.000Z',
    endedBy: 'handed_in',
    feedback: 'instant',
    marks: 'shown',
    score: 2,
    maxScore: 3,
    passPercent: 60,
    passed: true,
    questions: [],
    ...overrides,
  };
}

// Vitest hands CSS imports back empty, so the style contract is read from disk.
const css = readFileSync('src/styles/result.css', 'utf8');

describe('the verdict against the pass mark', () => {
  it('shows the server’s pass', () => {
    render(<ResultBlock attempt={done()} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Passed' })).toHaveAttribute('data-passed', 'true');
  });

  it('shows the server’s fail and does not grade it itself', () => {
    // Score and pass mark would pass here; the screen still follows the server's verdict.
    render(<ResultBlock attempt={done({ score: 3, passed: false })} />);
    const verdict = screen.getByRole('heading', { level: 2, name: 'Not passed' });
    expect(verdict).toHaveAttribute('data-passed', 'false');
  });

  it('shows no verdict when the quiz has no pass mark', () => {
    render(<ResultBlock attempt={done({ passPercent: null, passed: null })} />);
    expect(screen.getByRole('heading', { level: 2 })).not.toHaveAttribute('data-passed');
  });
});

describe('the printed result', () => {
  it('prints through the browser', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    render(<ResultBlock attempt={done()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Print this result' }));
    expect(print).toHaveBeenCalledOnce();
  });

  it('carries the quiz, the name and the date for the print-out', () => {
    const { container } = render(<ResultBlock attempt={done()} />);
    const sheet = container.querySelector('.result-print-only');
    expect(sheet).toHaveTextContent('Fire safety drill');
    expect(sheet).toHaveTextContent('Pat Jones');
    expect(sheet).toHaveTextContent('24 December 2026');
  });

  it('prints on A5 with 12 mm margins, exact colours and no buttons', () => {
    expect(css).toMatch(/size: A5;\s*margin: 12mm;/);
    expect(css).toContain('print-color-adjust: exact');
    expect(css).toMatch(/\.result-no-print\s*\{\s*display: none !important;/);
  });
});
