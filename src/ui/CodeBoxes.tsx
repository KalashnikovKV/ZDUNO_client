import { useState } from 'react';
import { CODE_LENGTH, cleanCode } from '../lib/code';

interface CodeBoxesProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
}

/**
 * Six character boxes of a printed form. One real input lies over the boxes, so typing, pasting,
 * autofill and screen readers behave like any text field. The row takes the full width of its
 * column, so its edges line up with the field and button below it.
 */
export function CodeBoxes({ id, value, onChange, invalid, describedBy, autoFocus }: CodeBoxesProps) {
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, CODE_LENGTH - 1);
  return (
    <div className="relative flex w-full gap-1.5 rounded-[4px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-form sm:gap-2">
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={`char-box h-14 w-auto min-w-0 flex-1 ${
            focused && index === active ? 'border-2 border-graphite' : ''
          } ${invalid ? 'border-pen' : ''}`}
        >
          {value[index] ?? (focused && index === active ? <span className="code-caret" /> : '')}
        </span>
      ))}
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(cleanCode(event.target.value))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        // Pasted codes may contain dashes or spaces; cleanCode drops them.
        maxLength={CODE_LENGTH + 4}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        autoFocus={autoFocus}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0"
      />
    </div>
  );
}
