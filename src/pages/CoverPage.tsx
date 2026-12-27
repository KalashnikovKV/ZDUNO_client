import { Link, useParams } from 'react-router-dom';
import { errorMessage, errorStatus } from '../api/errors';
import { feedbackOf, useGetQuizQuery } from '../api/quizApi';
import type { Feedback } from '../api/types';
import { DeletedNote, EarlierSheet } from '../components/EarlierSheet';
import { NAME_ID, StartForm } from '../components/StartForm';
import { cleanCode } from '../lib/code';
import { useEarlierSheet } from '../lib/earlierSheet';
import { useTheme } from '../lib/theme';
import { spoken } from '../lib/time';
import { useDocumentTitle } from '../lib/title';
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
  const {
    data: quiz,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetQuizQuery(code, { skip: code.length !== 6 });
  const earlier = useEarlierSheet(code);
  useTheme(quiz?.theme);
  useDocumentTitle(quiz ? `${quiz.title} · ZDUNO` : undefined);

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
        action={
          earlier.saved && earlier.attempt?.finished ? (
            <Link to={`/a/${earlier.saved.attemptId}`} className="btn btn-primary btn-big">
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
            className="btn btn-primary btn-big"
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

  const feedback = feedbackOf(quiz.feedback);

  return (
    <main className="screen">
      <header className="screen-head">
        <Link
          to="/"
          aria-label="ZDUNO, join another quiz"
          className="inline-flex shrink-0 items-center pointer-coarse:min-h-11"
        >
          <Logo className="text-2xl" />
        </Link>
        <p>
          <span className="sr-only">Quiz code </span>
          <span className="text-xl font-semibold tracking-wider">{code}</span>
        </p>
      </header>

      <h1 className="mt-8 break-words">{quiz.title}</h1>
      {quiz.description ? <p className="mt-3 text-lg">{quiz.description}</p> : null}

      <dl className="facts mt-7">
        {[
          ['Company', quiz.companyName],
          ['Questions', String(quiz.questionCount)],
          ['Time limit', spoken(quiz.timeLimitSeconds)],
          ['Points', String(quiz.maxScore)],
          ['Pass mark', quiz.passPercent === null ? 'None' : `${quiz.passPercent}%`],
        ].map(([label, value], index) => (
          <div key={label} className="min-w-0" data-wide={index === 0 || undefined}>
            <dt className="caption">{label}</dt>
            <dd className="text-xl font-semibold break-words">{value}</dd>
          </div>
        ))}
        <div data-wide>
          <dt className="caption">Marks</dt>
          <dd>{MARKS_ON_COVER[feedback]}</dd>
        </div>
      </dl>

      {earlier.saved ? (
        <EarlierSheet
          saved={earlier.saved}
          attempt={earlier.attempt}
          secondsLeft={earlier.secondsLeft}
          onForget={() => {
            earlier.forget();
            // The notice and its button are gone; the next step is the name.
            document.getElementById(NAME_ID)?.focus();
          }}
          onDeleted={earlier.onDeleted}
        />
      ) : earlier.deleted ? (
        <DeletedNote outcome={earlier.deleted} />
      ) : null}

      <StartForm
        code={code}
        idLabel={quiz.participantIdLabel ?? null}
        feedback={feedback}
        earlier={earlier.open ? 'open' : earlier.over ? 'over' : null}
      />
    </main>
  );
}
