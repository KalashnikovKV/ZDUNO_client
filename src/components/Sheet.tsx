import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { Attempt } from '../api/types';
import { canStartAgain } from '../lib/sheet';
import { useAnswering } from '../lib/answering';
import { useHandIn } from '../lib/handIn';
import { useOnline } from '../lib/online';
import { useQuestionFocus } from '../lib/questionFocus';
import { tabTimeLeft, useSecondsLeft } from '../lib/time';
import { useDocumentTitle } from '../lib/title';
import { Logo } from '../ui/Logo';
import { AnswerList } from './AnswerList';
import { DeleteSheet, type DeleteOutcome } from './DeleteSheet';
import { HandInPanel } from './HandInPanel';
import { QuestionRow } from './QuestionRow';
import { ResultBlock } from './ResultBlock';
import { SavedQuestionRow } from './SavedQuestionRow';
import { Steps } from './Steps';
import { Timer } from './Timer';

/**
 * One answer sheet: one question at a time while it is open, the result once it is handed in. How
 * answers reach the server is in lib/answering.ts, handing in is in lib/handIn.ts.
 */
export function Sheet({
  attempt,
  reload,
  onDeleted,
}: {
  attempt: Attempt;
  reload: () => void;
  onDeleted: (outcome: DeleteOutcome) => void;
}) {
  const online = useOnline();
  const answering = useAnswering(attempt, online);
  const { words, atRisk } = answering;
  const secondsLeft = useSecondsLeft(attempt, !attempt.finished);
  const timeUp = secondsLeft === 0;
  const handInRef = useRef<HTMLButtonElement>(null);
  const { current, goTo, focusHandIn } = useQuestionFocus(attempt, handInRef);
  const handingIn = useHandIn({ attempt, answering, timeUp, reload, goTo, focusHandIn });
  const top = useRef<HTMLElement>(null);
  const hiddenMarks = attempt.marks === 'hidden';
  const answered = attempt.questions.filter((question) =>
    attempt.finished ? question.answer : answering.stateOf(question) === 'done',
  ).length;
  const again = canStartAgain(attempt) && attempt.quiz.code ? `/q/${attempt.quiz.code}` : null;
  useDocumentTitle(
    attempt.finished
      ? `${hiddenMarks ? 'Handed in' : 'Your result'} · ${attempt.quiz.title}`
      : `${tabTimeLeft(secondsLeft)} left · ${attempt.quiz.title}`,
  );

  // A choice the server does not have lives only on this page: ask before it is lost.
  useEffect(() => {
    if (atRisk === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [atRisk]);

  // Show the grade when the sheet becomes finished. Handed in just now, focus goes to the grade too:
  // the hand-in button is gone, and a keyboard or screen reader user should hear the result.
  const openOnArrival = useRef(!attempt.finished);
  useEffect(() => {
    if (!attempt.finished) return;
    top.current?.scrollIntoView({ block: 'start' });
    if (openOnArrival.current) {
      openOnArrival.current = false;
      document.getElementById('result-title')?.focus({ preventScroll: true });
    }
  }, [attempt.finished]);

  function nextFrom(index: number) {
    const following = answering.nextAfter(index);
    return following && (() => goTo(following.id));
  }

  return (
    <main>
      <article ref={top} className="screen" aria-label={`Answer sheet: ${attempt.quiz.title}`}>
        <h1 className="sr-only">
          {attempt.finished ? (hiddenMarks ? 'Your sheet' : 'Your result') : 'Answer sheet'}:{' '}
          {attempt.quiz.title}
        </h1>
        <header className="screen-head">
          <Logo className="text-2xl" />
          {attempt.finished ? (
            <span className="font-medium">
              {attempt.endedBy === 'time_up'
                ? 'Time is up'
                : attempt.endedBy === 'closed'
                  ? 'Quiz closed'
                  : 'Handed in'}
            </span>
          ) : (
            <Timer secondsLeft={secondsLeft} />
          )}
        </header>

        {online ? null : (
          <p role="status" className="notice mt-3">
            {words.offline}
          </p>
        )}

        {attempt.finished ? (
          <>
            <ResultBlock attempt={attempt} />
            <AnswerList attempt={attempt} />
          </>
        ) : (
          <>
            {attempt.questions.length > 1 ? (
              <Steps
                steps={attempt.questions.map((question) => ({
                  id: question.id,
                  state: answering.stateOf(question),
                }))}
                current={current}
                doneWord={words.done}
                onGo={(index) => goTo(attempt.questions[index]!.id)}
              />
            ) : null}
            <ol aria-label="Questions" className="flex flex-1 flex-col">
              {attempt.questions.map((question, index) =>
                answering.kind === 'saved' ? (
                  <SavedQuestionRow
                    key={question.id}
                    question={question}
                    current={index === current}
                    locked={timeUp}
                    next={nextFrom(index)}
                    saver={answering.saver}
                  />
                ) : (
                  <QuestionRow
                    key={question.id}
                    attemptId={attempt.id}
                    question={question}
                    current={index === current}
                    // At 0:00 answers are refused; don't offer them while the hand-in is on its way.
                    locked={timeUp}
                    marksShown={attempt.marks === 'shown'}
                    next={nextFrom(index)}
                    onDraft={answering.onDraft}
                  />
                ),
              )}
            </ol>
          </>
        )}

        <footer className="mt-3">
          {attempt.finished ? (
            <div className="mt-4 grid gap-3">
              {again ? (
                <Link to={again} className="btn btn-primary btn-big">
                  Start again
                </Link>
              ) : null}
              <Link to="/" className={`btn btn-big ${again ? 'btn-secondary' : 'btn-primary'}`}>
                Join another quiz
              </Link>
              <DeleteSheet
                attemptId={attempt.id}
                participantName={attempt.participantName}
                score={attempt.score}
                maxScore={attempt.maxScore}
                offerPrint={!hiddenMarks}
                onDeleted={onDeleted}
                className="justify-self-center"
              />
            </div>
          ) : (
            <HandInPanel
              attempt={attempt}
              answering={answering}
              handingIn={handingIn}
              blank={attempt.questions.length - answered}
              buttonRef={handInRef}
              goTo={goTo}
            />
          )}
        </footer>

        {/* Whose sheet this is, below the work: it matters on a shared phone, not on every question. */}
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4">
          <div className="min-w-0">
            <dt className="caption">Name</dt>
            <dd className="line-clamp-2 break-words">{attempt.participantName}</dd>
            {attempt.participantId ? (
              // The label and the ID on lines of their own: an ID like E-4711 must not break at its dash.
              <dd className="mt-1">
                <span className="caption block">
                  {attempt.quiz.participantIdLabel ?? 'ID'}
                  <span className="sr-only">:</span>
                </span>
                <span className="block break-words">{attempt.participantId}</span>
              </dd>
            ) : null}
          </div>
          <div className="min-w-0">
            <dt className="caption">{words.doneCaption}</dt>
            <dd className="tabular">
              {answered} of {attempt.questions.length}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="caption">Quiz</dt>
            <dd className="break-words">{attempt.quiz.title}</dd>
          </div>
          <div className="min-w-0">
            <dt className="caption">Company</dt>
            <dd className="line-clamp-2 break-words">{attempt.quiz.companyName}</dd>
          </div>
        </dl>
        {attempt.finished ? null : <p className="mt-3 text-small text-ink-soft">{words.how}</p>}
      </article>
    </main>
  );
}
