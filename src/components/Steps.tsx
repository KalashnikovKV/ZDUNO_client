import { useEffect, useRef } from 'react';

export interface Step {
  id: string;
  /** Marked or saved; chosen but not marked yet; or not answered. */
  state: 'done' | 'draft' | 'open';
}

const SPOKEN: Record<Step['state'], string> = { done: '', draft: ', not marked yet', open: ', blank' };

/** A long quiz keeps its bubbles on one line that scrolls sideways. */
const ONE_LINE_FROM = 17;

/** The questions as numbered bubbles: filled once answered, white for the one on screen. */
export function Steps({
  steps,
  current,
  doneWord,
  onGo,
}: {
  steps: Step[];
  current: number;
  doneWord: string;
  onGo: (index: number) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const long = steps.length >= ONE_LINE_FROM;
  useEffect(() => {
    const strip = nav.current;
    const step = strip?.children[current] as HTMLElement | undefined;
    if (!long || !strip || !step) return;
    strip.scrollLeft = step.offsetLeft - strip.offsetLeft - (strip.clientWidth - step.offsetWidth) / 2;
  }, [current, long]);
  return (
    <nav ref={nav} aria-label="Go to a question" className="steps" data-long={long || undefined}>
      {steps.map((step, index) => (
        <button
          key={step.id}
          type="button"
          className="step"
          data-state={step.state}
          aria-current={index === current ? 'step' : undefined}
          aria-label={`Question ${index + 1}${step.state === 'done' ? `, ${doneWord}` : SPOKEN[step.state]}`}
          onClick={() => onGo(index)}
        >
          <span>{index + 1}</span>
        </button>
      ))}
    </nav>
  );
}
