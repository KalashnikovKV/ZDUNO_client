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
 * Six bubbles that fill in as the code is typed. One real input lies over them, so typing,
 * pasting, autofill and screen readers behave like any text field.
 */
export function CodeBoxes({ id, value, onChange, invalid, describedBy, autoFocus }: CodeBoxesProps) {
  const [focused, setFocused] = useState(false);
  // The bubble the next character goes to; the last one once the code is complete.
  const active = Math.min(value.length, CODE_LENGTH - 1);
  return (
    <div className="relative">
      <div className="code" aria-hidden="true">
        {Array.from({ length: CODE_LENGTH }, (_, index) => {
          const filled = index < value.length;
          return (
            <span
              key={index}
              data-filled={filled || undefined}
              data-active={(focused && index === active) || undefined}
              data-invalid={(invalid && !filled) || undefined}
            >
              {filled ? (
                <span>{value[index]}</span>
              ) : focused && index === value.length ? (
                <span className="code-caret" />
              ) : null}
            </span>
          );
        })}
      </div>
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
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-base text-transparent caret-transparent opacity-0"
      />
    </div>
  );
}

/** A code to read, not to type: on the live quiz and the presenter screen. */
export function CodeBubbles({
  code,
  line,
  className = '',
}: {
  code: string;
  line?: boolean;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={`Code ${code.split('').join(' ')}`}
      data-line={line || undefined}
      className={`code ${className}`}
    >
      {[...code].map((character, index) => (
        <span key={index} data-filled aria-hidden="true">
          <span>{character}</span>
        </span>
      ))}
    </div>
  );
}
