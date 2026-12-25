import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CODE_LENGTH } from '../lib/code';
import { useTheme } from '../lib/theme';
import { CodeBoxes } from '../ui/CodeBoxes';
import { Logo } from '../ui/Logo';

export function JoinPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);
  const incomplete = code.length < CODE_LENGTH;
  // The join page belongs to no company: always the default form green.
  useTheme(undefined);

  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-3 pb-8 pt-[12vh] sm:px-6">
      <section className="sheet join-sheet w-full max-w-[29rem]">
        <header className="border-b-2 border-graphite px-6 pb-5 pt-7 sm:px-9">
          <Logo className="text-[3.25rem]" />
          <p className="form-line mt-3">Answer sheet · Form ZD-00 · Sheet 1/1</p>
        </header>
        <form
          className="px-6 pb-9 pt-7 sm:px-9"
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (!incomplete) void navigate(`/q/${code}`);
          }}
        >
          <h1 className="text-[1.75rem]">Join a quiz</h1>
          <label htmlFor="code" className="label mt-5 mb-2">
            Quiz code
          </label>
          <CodeBoxes
            id="code"
            value={code}
            onChange={setCode}
            invalid={touched && incomplete}
            describedBy="code-help"
            autoFocus
          />
          <p
            id="code-help"
            className={`mt-2 text-sm ${touched && incomplete ? 'text-pen' : 'text-graphite-soft'}`}
          >
            {touched && incomplete
              ? `The code has ${CODE_LENGTH} letters and digits.`
              : 'Six letters and digits. The organizer shows it on screen.'}
          </p>
          <button type="submit" className="btn btn-primary mt-7 w-full">
            Open the quiz
          </button>
        </form>
      </section>
    </main>
  );
}
