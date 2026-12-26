import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { forgetAllAttempts, hasSavedAttempts } from '../lib/attempts';
import { CODE_LENGTH } from '../lib/code';
import { useTheme } from '../lib/theme';
import { useDocumentTitle } from '../lib/title';
import { CodeBoxes } from '../ui/CodeBoxes';
import { Logo } from '../ui/Logo';

export function JoinPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);
  // A shared phone or kiosk: the next person can clear every sheet kept here.
  const [kept, setKept] = useState(hasSavedAttempts);
  const [cleared, setCleared] = useState(false);
  const incomplete = code.length < CODE_LENGTH;
  // The join page belongs to no company: always the default yellow.
  useTheme(undefined);
  useDocumentTitle('Enter the code · ZDUNO');

  return (
    <main className="screen">
      <header className="screen-head">
        <Logo className="text-2xl" />
      </header>
      <form
        className="flex flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          setTouched(true);
          if (!incomplete) void navigate(`/q/${code}`);
        }}
      >
        <h1 className="mt-8 mb-6">Enter the quiz code</h1>
        <label htmlFor="code" className="sr-only">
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
        <p id="code-help" className={`mt-6 ${touched && incomplete ? 'font-medium text-wrong' : ''}`}>
          {touched && incomplete
            ? `The code has ${CODE_LENGTH} letters and digits.`
            : 'Six letters and digits. The organizer shows it on screen.'}
        </p>
        <div className="screen-gap" />
        <button type="submit" className="btn btn-primary btn-big">
          Open the quiz
        </button>
        {kept ? (
          <button
            type="button"
            className="btn btn-quiet mt-2 whitespace-normal"
            onClick={() => {
              forgetAllAttempts();
              setKept(false);
              setCleared(true);
              document.getElementById('code')?.focus();
            }}
          >
            Forget all sheets on this device
          </button>
        ) : null}
      </form>
      <p role="status" className={cleared ? 'mt-3 text-center' : 'sr-only'}>
        {cleared ? 'This device no longer keeps any sheets.' : ''}
      </p>
    </main>
  );
}
