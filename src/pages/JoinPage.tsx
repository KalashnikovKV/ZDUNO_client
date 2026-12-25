import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { forgetAllAttempts, hasSavedAttempts } from '../lib/attempts';
import { CODE_LENGTH } from '../lib/code';
import { useTheme } from '../lib/theme';
import { CodeBoxes } from '../ui/CodeBoxes';
import { Logo } from '../ui/Logo';
import { useDocumentTitle } from '../lib/title';

export function JoinPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);
  // A shared phone or kiosk: the next person can clear every sheet kept here.
  const [kept, setKept] = useState(hasSavedAttempts);
  const [cleared, setCleared] = useState(false);
  const incomplete = code.length < CODE_LENGTH;
  // The join page belongs to no company: always the default form green.
  useTheme(undefined);
  useDocumentTitle('Enter the code · ZDUNO');

  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-3 pb-8 pt-[12vh] sm:px-6">
      <section className="sheet join-sheet mx-auto w-full max-w-[29rem]">
        <header className="border-b-2 border-rule px-6 pb-5 pt-7 sm:px-9">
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
        {kept ? (
          <div className="border-t border-form-line px-6 py-4 sm:px-9">
            <button
              type="button"
              className="btn btn-quiet -mx-2 whitespace-normal"
              onClick={() => {
                forgetAllAttempts();
                setKept(false);
                setCleared(true);
                document.getElementById('code')?.focus();
              }}
            >
              Forget all sheets on this device
            </button>
          </div>
        ) : null}
        <p role="status" className={cleared ? 'px-6 pb-4 text-sm text-graphite-soft sm:px-9' : 'sr-only'}>
          {cleared ? 'This device no longer keeps any sheets.' : ''}
        </p>
      </section>
    </main>
  );
}
