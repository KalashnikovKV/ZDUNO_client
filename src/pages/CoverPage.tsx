import { skipToken } from '@reduxjs/toolkit/query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  errorMessage,
  errorStatus,
  feedbackOf,
  fieldError,
  useGetAttemptQuery,
  useGetQuizQuery,
  useStartAttemptMutation,
  type Attempt,
  type EndedBy,
  type Feedback,
} from '../api/quizApi';
import { DeleteSheet, type DeleteOutcome } from '../components/DeleteSheet';
import { forgetAttempt, latestAttemptFor, markFinished, type SavedAttempt } from '../lib/attempts';
import { cleanCode } from '../lib/code';
import { useTheme } from '../lib/theme';
import { spoken, useSecondsLeft } from '../lib/time';
import { useDocumentTitle } from '../lib/title';
import { Field } from '../ui/Field';
import { Logo } from '../ui/Logo';
import { MessageSheet } from './MessageSheet';

/** When the participant sees marks, said on the cover before they start (the quiz's feedback). */
const MARKS_ON_COVER: Record<Feedback, string> = {
  instant: 'You see each mark as soon as you mark an answer.',
  on_hand_in: 'You see your score when you hand in the sheet. You can change answers until then.',
  after_close:
    'Your marks appear after the organizer closes the quiz. You can change answers until you hand in.',
};

export function CoverPage() {
  const code = cleanCode(useParams().code ?? '');
  // A new code is a new cover: what this device remembers belongs to the code it was read for.
  return <Cover key={code} code={code} />;
}

function Cover({ code }: { code: string }) {
  const navigate = useNavigate();
  const {
    data: quiz,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetQuizQuery(code, { skip: code.length !== 6 });
  const [start, started] = useStartAttemptMutation();
  // A second Enter before the first answer arrives must not start a second sheet.
  const starting = useRef(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [participantId, setParticipantId] = useState('');
  const [idError, setIdError] = useState<string | null>(null);
  const [previous, setPrevious] = useState(() => latestAttemptFor(code));
  // The earlier sheet was deleted from here: say so where it was.
  const [deleted, setDeleted] = useState<DeleteOutcome | null>(null);
  const deletedRef = useRef<HTMLParagraphElement>(null);
  // What became of the sheet this device started last: still open, handed in, or gone.
  // Read afresh on every visit: a cached copy may say "open" for a sheet handed in since.
  const { data: earlierData, error: earlierError } = useGetAttemptQuery(previous?.attemptId ?? skipToken, {
    refetchOnMountOrArgChange: true,
  });
  // A skipped query keeps its last data: once the sheet is forgotten, it says nothing more here.
  const earlier = previous ? earlierData : undefined;
  const earlierGone = errorStatus(earlierError) === 404;
  // The organizer removed it or deleted the quiz: stop offering it here.
  useEffect(() => {
    if (previous && earlierGone) forgetAttempt(previous.attemptId);
  }, [previous, earlierGone]);
  // Handed in: a shared device keeps it for a short while only, or a week while the server keeps
  // its marks hidden until the quiz closes.
  const earlierFinished = Boolean(earlier?.finished);
  const earlierAwaitsMarks = earlier?.marks === 'hidden';
  useEffect(() => {
    if (previous && earlierFinished) markFinished(previous.attemptId, earlierAwaitsMarks);
  }, [previous, earlierFinished, earlierAwaitsMarks]);
  const unfinished = Boolean(earlier && !earlier.finished);
  const secondsLeft = useSecondsLeft(earlier, unfinished);
  // Time ran out on that sheet, though the server may not have closed it yet (grace period).
  const stillOpen = unfinished && secondsLeft > 0;
  const takenBefore = Boolean(earlier?.finished) || (unfinished && !stillOpen);
  useTheme(quiz?.theme);
  useDocumentTitle(quiz ? `${quiz.title} · ZDUNO` : undefined);

  // The server erased the earlier sheet (or no longer had it); quizApi already forgot its token.
  function onEarlierDeleted(outcome: DeleteOutcome) {
    setPrevious(undefined);
    setDeleted(outcome);
  }
  useEffect(() => {
    // The dialog and its button are gone: the note in their place takes focus and is read out.
    if (deleted) deletedRef.current?.focus();
  }, [deleted]);

  // A shared device: the earlier sheet is someone else's. Drop its token from this device.
  function forgetEarlier() {
    if (!previous) return;
    forgetAttempt(previous.attemptId);
    setPrevious(undefined);
    // The notice and its button are gone; the next step is the name.
    document.getElementById('name')?.focus();
  }

  if (code.length !== 6 || errorStatus(error) === 404 || errorStatus(error) === 400) {
    return (
      <MessageSheet title="No quiz with this code">
        Check the code with the organizer and type it again.
      </MessageSheet>
    );
  }
  if (errorStatus(error) === 410) {
    // Closing the quiz does not take away the grade of a sheet started on this device.
    return (
      <MessageSheet
        title="This quiz is closed"
        stamp="CLOSED"
        action={
          previous && earlier?.finished ? (
            <Link to={`/a/${previous.attemptId}`} className="btn btn-primary">
              See my result
            </Link>
          ) : null
        }
      >
        This quiz is closed for answers. Ask the organizer for a new code.
      </MessageSheet>
    );
  }
  if (error) {
    // A 429 carries the server's words: which limit, and how long to wait.
    return (
      <MessageSheet
        title={errorStatus(error) === 429 ? 'Too many tries in a row' : 'Could not open the quiz'}
        action={
          <button
            type="button"
            className="btn btn-primary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            {isFetching ? 'Loading…' : 'Try again'}
          </button>
        }
      >
        {errorMessage(error)}
      </MessageSheet>
    );
  }
  if (isLoading || !quiz) return <MessageSheet title="Opening the quiz…" busy />;

  // The organizer asks for an ID next to the name (an employee number, an e-mail): then it is required.
  const idLabel = quiz.participantIdLabel ?? null;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    const trimmedId = participantId.trim();
    const missingName = !trimmed;
    const missingId = idLabel !== null && !trimmedId;
    if (missingName) setNameError('Enter your name so the organizer can find your result.');
    if (missingId) setIdError('Fill this in. The organizer needs it to find your result.');
    if (missingName || missingId) {
      document.getElementById(missingName ? 'name' : 'participant-id')?.focus();
      return;
    }
    if (starting.current) return;
    starting.current = true;
    try {
      const result = await start(
        idLabel === null ? { code, name: trimmed } : { code, name: trimmed, participantId: trimmedId },
      );
      if ('data' in result && result.data) void navigate(`/a/${result.data.attempt.id}`);
      // The server refused the name or the ID itself (hidden characters, too long): its words go
      // under the field, and the first refused field takes focus.
      const refusedName = 'error' in result ? fieldError(result.error, 'name') : undefined;
      const refusedId = 'error' in result ? fieldError(result.error, 'participantId') : undefined;
      if (refusedName) setNameError(refusedName);
      if (refusedId) setIdError(refusedId);
      if (refusedName || refusedId) document.getElementById(refusedName ? 'name' : 'participant-id')?.focus();
    } finally {
      starting.current = false;
    }
  }

  const refusedField =
    fieldError(started.error, 'name') !== undefined ||
    fieldError(started.error, 'participantId') !== undefined;
  const feedback = feedbackOf(quiz.feedback);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-6xl sm:px-6 sm:pt-[12vh] sm:pb-10">
      <section className="sheet cover mx-auto min-h-dvh w-full max-w-[40rem] border-x-0 sm:min-h-0 sm:border-x">
        <header className="flex items-center justify-between gap-4 border-b-2 border-rule px-6 py-4 sm:px-10">
          <Link
            to="/"
            aria-label="ZDUNO, join another quiz"
            className="inline-flex shrink-0 items-center pointer-coarse:min-h-11"
          >
            <Logo className="text-[1.75rem]" />
          </Link>
          <p className="text-right">
            <span className="label">Quiz code</span>
            <span className="cover-code condensed tabular text-lg font-semibold">{code}</span>
          </p>
        </header>

        <div className="px-6 pt-8 sm:px-10">
          <h1 className="text-[2.25rem] sm:text-[2.625rem]">{quiz.title}</h1>
          {quiz.description ? (
            <p className="mt-3 max-w-[60ch] text-graphite-soft">{quiz.description}</p>
          ) : null}
        </div>

        <dl className="cover-fields mt-7 border-y border-form-line bg-form-line">
          {[
            ['Company', quiz.companyName],
            ['Questions', String(quiz.questionCount)],
            ['Time limit', spoken(quiz.timeLimitSeconds)],
            ['Points', String(quiz.maxScore)],
            ['Pass mark', quiz.passPercent === null ? 'None' : `${quiz.passPercent}%`],
          ].map(([label, value]) => (
            <div key={label} className="cover-field">
              <dt className="label">{label}</dt>
              <dd className="condensed tabular text-xl font-semibold break-words">{value}</dd>
            </div>
          ))}
          <div className="cover-field cover-field--wide">
            <dt className="label">Marks</dt>
            <dd className="max-w-[60ch]">{MARKS_ON_COVER[feedback]}</dd>
          </div>
        </dl>

        {previous && !earlierGone ? (
          <EarlierSheet
            saved={previous}
            attempt={earlier}
            secondsLeft={secondsLeft}
            onForget={forgetEarlier}
            onDeleted={onEarlierDeleted}
          />
        ) : deleted ? (
          <p ref={deletedRef} tabIndex={-1} role="status" className="notice mx-6 mt-6 sm:mx-10">
            {deleted === 'deleted'
              ? 'Your sheet is deleted. Your name, answers and score are erased from ZDUNO, and the organizer no longer sees them.'
              : 'This sheet was already deleted, so nothing is left of it on ZDUNO. This device has forgotten it too.'}
          </p>
        ) : null}

        <form onSubmit={onSubmit} className="px-6 pb-9 pt-7 sm:px-10" noValidate>
          <Field
            id="name"
            label="Your name"
            error={nameError}
            hint="The organizer sees it next to your score."
          >
            <input
              id="name"
              className="input cover-line text-xl"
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
              id="participant-id"
              label={idLabel}
              error={idError}
              hint="Only the organizer sees it, next to your name."
              className="mt-6"
            >
              <input
                id="participant-id"
                className="input cover-line text-xl"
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
          <div className="cover-foot mt-8">
            <p className="condensed text-lg font-semibold text-form">
              Do not turn the page until you are ready.
            </p>
            <button
              type="submit"
              className={`btn w-full sm:w-auto ${stillOpen ? 'btn-secondary' : 'btn-primary'}`}
              disabled={started.isLoading}
            >
              {started.isLoading
                ? 'Starting…'
                : stillOpen
                  ? 'Start a new sheet'
                  : takenBefore
                    ? 'Start again'
                    : 'Start the quiz'}
            </button>
          </div>
          <p className="mt-3 text-sm text-graphite-soft">
            {stillOpen
              ? 'A new sheet does not replace the open one: the organizer sees both.'
              : feedback === 'instant'
                ? 'The timer starts when you press Start. Each answer is final once marked.'
                : 'The timer starts when you press Start. Each answer is saved as you choose it.'}
          </p>
        </form>
      </section>
    </main>
  );
}

const ENDED_ON_COVER: Record<EndedBy, string> = {
  handed_in: 'You handed in this quiz',
  time_up: 'Time ran out on your sheet',
  closed: 'The quiz closed before you handed in your sheet',
};

/** The same, short, for a sheet whose marks come after the quiz closes. */
const ENDED_SHORT: Record<EndedBy, string> = {
  handed_in: 'Handed in',
  time_up: 'Time ran out',
  closed: 'Quiz closed',
};

/** The sheet this device started before: continue it while it is open, or look at the grade. */
function EarlierSheet({
  saved,
  attempt,
  secondsLeft,
  onForget,
  onDeleted,
}: {
  saved: SavedAttempt;
  attempt?: Attempt;
  secondsLeft: number;
  onForget: () => void;
  onDeleted: (outcome: DeleteOutcome) => void;
}) {
  const link = `/a/${saved.attemptId}`;
  if (attempt && !attempt.finished)
    return <OpenSheet attempt={attempt} link={link} secondsLeft={secondsLeft} onForget={onForget} />;
  // Handed in, the marks still hidden by the server until the organizer closes the quiz. The cover
  // re-reads the sheet on every visit, so they show here once the quiz is closed.
  const awaiting = attempt?.finished && (attempt.marks === 'hidden' || attempt.score === null);
  return (
    <div className="notice mx-6 mt-6 sm:mx-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {awaiting ? (
          <div className="min-w-0 break-words">
            <p className="font-semibold">
              {ENDED_SHORT[attempt.endedBy ?? 'handed_in']} · marks after the quiz closes
            </p>
            <p>Sheet of {attempt.participantName}. Come back here then to see your marks.</p>
          </div>
        ) : (
          <p className="min-w-0 break-words">
            {attempt?.finished
              ? `${ENDED_ON_COVER[attempt.endedBy ?? 'handed_in']} as ${attempt.participantName}: ${attempt.score} of ${attempt.maxScore} points.`
              : `You started this quiz as ${saved.name}.`}
          </p>
        )}
        <Link to={link} className="btn btn-secondary">
          {awaiting ? 'See my sheet' : attempt?.finished ? 'See my result' : 'Open my sheet'}
        </Link>
      </div>
      <ForgetButton onForget={onForget}>
        {attempt?.finished ? (
          // A handed-in sheet can be erased for good, not only forgotten here.
          <DeleteSheet
            attemptId={saved.attemptId}
            participantName={attempt.participantName}
            score={attempt.score}
            maxScore={attempt.maxScore}
            onDeleted={onDeleted}
            className="-mx-2"
          />
        ) : null}
      </ForgetButton>
    </div>
  );
}

function OpenSheet({
  attempt,
  link,
  secondsLeft,
  onForget,
}: {
  attempt: Attempt;
  link: string;
  secondsLeft: number;
  onForget: () => void;
}) {
  const answered = attempt.questions.filter((question) => question.answer !== null).length;
  const timeUp = secondsLeft === 0;
  return (
    <div className="notice mx-6 mt-6 sm:mx-10">
      <p className="font-semibold">{timeUp ? 'Your time is up' : 'Your sheet is still open'}</p>
      <p className="break-words">
        {attempt.participantName}, {answered} of {attempt.questions.length} answered
        {timeUp ? '. Open the sheet to see your result.' : `, ${spoken(secondsLeft)} left.`}
      </p>
      <Link to={link} className={`btn mt-3 w-full ${timeUp ? 'btn-secondary' : 'btn-primary'}`}>
        {timeUp ? 'See my result' : 'Open my sheet'}
      </Link>
      <ForgetButton onForget={onForget} />
    </div>
  );
}

/**
 * For a shared phone or kiosk: the next person removes the previous person's sheet from it.
 * It sits right under the main button, so it asks once before forgetting.
 */
function ForgetButton({ onForget, children }: { onForget: () => void; children?: React.ReactNode }) {
  const [asking, setAsking] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (asking) confirmRef.current?.focus();
    else if (answered.current) askRef.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1">
        <button
          ref={askRef}
          type="button"
          className="btn btn-quiet -mx-2 whitespace-normal"
          onClick={() => setAsking(true)}
        >
          Not you? Forget this sheet
        </button>
        {children}
      </div>
    );
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <p className="mr-auto">Forget this sheet on this device? The organizer keeps it.</p>
      <button ref={confirmRef} type="button" className="btn btn-secondary" onClick={onForget}>
        Forget the sheet
      </button>
      <button
        type="button"
        className="btn btn-quiet"
        onClick={() => {
          answered.current = true;
          setAsking(false);
        }}
      >
        Keep it
      </button>
    </div>
  );
}
