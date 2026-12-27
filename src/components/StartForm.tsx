import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, fieldError, type AnyError } from '../api/errors';
import { useStartAttemptMutation } from '../api/quizApi';
import type { Feedback } from '../api/types';
import { Field } from '../ui/Field';

/** The name field: the cover moves focus to it when an earlier sheet is forgotten. */
export const NAME_ID = 'name';
const ID_ID = 'participant-id';

/** Name (and the ID, when the organizer asks for one), then the button that starts the clock. */
export function StartForm({
  code,
  idLabel,
  feedback,
  earlier,
}: {
  code: string;
  /** What the organizer calls the ID (an employee number, an e-mail): then it is required. */
  idLabel: string | null;
  feedback: Feedback;
  /** The sheet this device started before, if it knows one: still open, or over. */
  earlier: 'open' | 'over' | null;
}) {
  const navigate = useNavigate();
  const [start, started] = useStartAttemptMutation();
  // A second Enter before the first answer arrives must not start a second sheet.
  const starting = useRef(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [participantId, setParticipantId] = useState('');
  const [idError, setIdError] = useState<string | null>(null);

  /** Puts the problems under their fields and takes focus to the first; false when there are none. */
  function showProblems(nameProblem: string | undefined, idProblem: string | undefined) {
    if (nameProblem) setNameError(nameProblem);
    if (idProblem) setIdError(idProblem);
    if (!nameProblem && !idProblem) return false;
    document.getElementById(nameProblem ? NAME_ID : ID_ID)?.focus();
    return true;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    const trimmedId = participantId.trim();
    const incomplete = showProblems(
      trimmed ? undefined : 'Enter your name so the organizer can find your result.',
      idLabel === null || trimmedId ? undefined : 'Fill this in. The organizer needs it to find your result.',
    );
    if (incomplete || starting.current) return;
    starting.current = true;
    try {
      const { attempt } = await start(
        idLabel === null ? { code, name: trimmed } : { code, name: trimmed, participantId: trimmedId },
      ).unwrap();
      void navigate(`/a/${attempt.id}`);
    } catch (error) {
      // The server refused the name or the ID itself (hidden characters, too long): its words go
      // under the field. Anything else is said above the button.
      const failure = error as AnyError;
      showProblems(fieldError(failure, 'name'), fieldError(failure, 'participantId'));
    } finally {
      starting.current = false;
    }
  }

  const refusedField =
    fieldError(started.error, 'name') !== undefined ||
    fieldError(started.error, 'participantId') !== undefined;

  return (
    <form onSubmit={onSubmit} className="mt-8 flex flex-1 flex-col" noValidate>
      <Field
        id={NAME_ID}
        label="Your name"
        error={nameError}
        hint="The organizer sees it next to your score."
      >
        <input
          id={NAME_ID}
          className="input input-big"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setNameError(null);
          }}
          maxLength={60}
          autoComplete="name"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? 'name-error' : 'name-hint'}
        />
      </Field>
      {idLabel === null ? null : (
        <Field
          id={ID_ID}
          label={idLabel}
          error={idError}
          hint="Only the organizer sees it, next to your name."
          className="mt-6"
        >
          <input
            id={ID_ID}
            className="input input-big"
            value={participantId}
            onChange={(event) => {
              setParticipantId(event.target.value);
              setIdError(null);
            }}
            maxLength={64}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
      )}
      {started.error && !refusedField ? (
        <p role="alert" className="notice mt-5" data-tone="error">
          {errorMessage(started.error)}
        </p>
      ) : null}
      <div className="screen-gap" />
      <button
        type="submit"
        className={`btn btn-big ${earlier === 'open' ? 'btn-secondary' : 'btn-primary'}`}
        disabled={started.isLoading}
      >
        {started.isLoading
          ? 'Starting…'
          : earlier === 'open'
            ? 'Start a new sheet'
            : earlier === 'over'
              ? 'Start again'
              : 'Start the quiz'}
      </button>
      <p className="mt-3 text-small text-ink-soft">
        {earlier === 'open'
          ? 'A new sheet does not replace the open one: the organizer sees both.'
          : feedback === 'instant'
            ? 'The timer starts when you press Start. Each answer is final once marked.'
            : 'The timer starts when you press Start. Each answer is saved as you choose it.'}
      </p>
    </form>
  );
}
