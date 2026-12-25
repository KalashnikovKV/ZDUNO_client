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
const edge = readFileSync('public/stamp-edge.svg', 'utf8');
const csp = readFileSync('nginx/security-headers.conf', 'utf8');

describe('the result stamp', () => {
  it('stamps the server’s pass in red pen', () => {
    render(<ResultBlock attempt={done()} />);
    const stamp = screen.getByRole('heading', { level: 2, name: 'Passed' });
    expect(stamp).toHaveClass('stamp');
    expect(stamp).toHaveAttribute('data-passed', 'true');
  });

  it('stamps a fail in graphite and does not grade it itself', () => {
    // Score and pass mark would pass here; the stamp still follows the server's verdict.
    render(<ResultBlock attempt={done({ score: 3, passed: false })} />);
    const stamp = screen.getByRole('heading', { level: 2, name: 'Not passed' });
    expect(stamp).toHaveAttribute('data-passed', 'false');
  });

  it('shows no stamp when the quiz has no pass mark', () => {
    render(<ResultBlock attempt={done({ passPercent: null, passed: null })} />);
    expect(screen.getByRole('heading', { level: 2 })).not.toHaveClass('stamp');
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

  it('prints on A5 with 12 mm margins, exact colours and no buttons, and keeps motion optional', () => {
    expect(css).toMatch(/size: A5;\s*margin: 12mm;/);
    expect(css).toContain('print-color-adjust: exact');
    expect(css).toMatch(/\.result-no-print\s*\{\s*display: none !important;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.stamp\s*\{\s*animation: none;/);
    expect(css).toMatch(/animation: stamp-thud (\d+)ms/);
    expect(Number(/stamp-thud (\d+)ms/.exec(css)?.[1])).toBeLessThanOrEqual(220);
  });

  it('prints the stamp without its masked edge, which Chrome’s PDF output smears beside a tilted box', () => {
    const print = css.slice(css.indexOf('@media print'));
    expect(print).toMatch(/\.stamp\s*\{[^}]*-webkit-mask: none;\s*mask: none;/);
  });

  it('loads the stamp edge from its own origin, as the CSP allows', () => {
    expect(edge).toMatch(/^<svg /);
    expect(csp).toContain("img-src 'self'");
  });
});
