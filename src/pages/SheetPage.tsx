import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { SerializedError } from '@reduxjs/toolkit';
import { QueryStatus, type FetchBaseQueryError } from '@reduxjs/toolkit/query';
import {
  alreadyMarked,
  answerKey,
  errorStatus,
  quizApi,
  sheetErrorMessage,
  useFinishMutation,
  useGetAttemptQuery,
  type Attempt,
} from '../api/quizApi';
import { QuestionRow } from '../components/QuestionRow';
import { ResultBlock } from '../components/ResultBlock';
import { Timer } from '../components/Timer';
import { findAttempt, forgetAttempt, markFinished } from '../lib/attempts';
import { useOnline } from '../lib/online';
import { questionFormId } from '../lib/sheet';
import { useTheme } from '../lib/theme';
import { tabTimeLeft, useSecondsLeft } from '../lib/time';
import { useDocumentTitle } from '../lib/title';
import type { AppDispatch, RootState } from '../store';
import { Logo } from '../ui/Logo';
import { MessageSheet } from './MessageSheet';

export function SheetPage() {
  const attemptId = useParams().attemptId ?? '';
  // A new key per sheet: jumping through history from one sheet to another (same route) must not
  // carry over the device check, the hand-in state or unmarked choices of the previous one.
  return <SheetLoader key={attemptId} attemptId={attemptId} />;
}

function SheetLoader({ attemptId }: { attemptId: string }) {
  const [known] = useState(() => Boolean(findAttempt(attemptId)));
  const {
    data: attempt,
    error,
    isFetching,
    refetch,
  } = useGetAttemptQuery(attemptId, { skip: !known, refetchOnReconnect: true });
  const gone = known && errorStatus(error) === 404;
  useTheme(gone ? undefined : attempt?.quiz.theme);

  // The server no longer has this sheet (removed by the organizer, or the quiz was deleted):
  // stop offering it on the cover.
  useEffect(() => {
    if (gone) forgetAttempt(attemptId);
  }, [gone, attemptId]);
  // Handed in: a shared device keeps it for a short while only.
  const finished = Boolean(attempt?.finished);
  useEffect(() => {
    if (finished) markFinished(attemptId);
  }, [finished, attemptId]);

  if (gone) {
    return (
      <MessageSheet title="This sheet is no longer available">
        The organizer removed it or deleted the quiz. Enter the quiz code again to start a new sheet.
      </MessageSheet>
    );
  }
  if (!known) {
    return (
      <MessageSheet title="This sheet is not on this device">
        Answer sheets stay in the browser where the quiz was started. Enter the quiz code again to start a new
        sheet.
      </MessageSheet>
    );
  }
  // A sheet already on screen stays there when a later re-read fails (a lost connection).
  if (attempt) return <Sheet attempt={attempt} reload={() => void refetch()} />;
  if (error) {
    return (
      <MessageSheet
        title="Could not load your sheet"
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
        {sheetErrorMessage(error)}
      </MessageSheet>
    );
  }
  return <MessageSheet title="Loading your sheet…" busy />;
}

function Sheet({ attempt, reload }: { attempt: Attempt; reload: () => void }) {
  const dispatch = useDispatch<AppDispatch>();
  const [finish, finishing] = useFinishMutation();
  // Chosen answers are being marked on the way to handing in.
  const [markingDrafts, setMarkingDrafts] = useState(false);
  const [draftsFailed, setDraftsFailed] = useState(false);
  // The first question whose mark was refused on hand-in: its button takes focus once enabled again.
  // A new object per refusal, so the same question takes focus again after a second refusal.
  const [refused, setRefused] = useState<{ questionId: string } | null>(null);
  const handingIn = markingDrafts || finishing.isLoading;
  // An answer on its way to the server: at 0:00 the hand-in waits for it, or it would be lost.
  // Every answer is keyed by answerKey, so the keys say which sheet it belongs to.
  const marksInFlight = useSelector((state: RootState) =>
    Object.entries(state.quizApi.mutations).some(
      ([key, mutation]) =>
        key.startsWith(answerKey(attempt.id, '')) && mutation?.status === QueryStatus.pending,
    ),
  );
  const [confirming, setConfirming] = useState(false);
  const secondsLeft = useSecondsLeft(attempt, !attempt.finished);
  const timeUp = secondsLeft === 0;
  const name = attempt.quiz.title;
  useDocumentTitle(attempt.finished ? `Your result · ${name}` : `${tabTimeLeft(secondsLeft)} left · ${name}`);
  const total = (Date.parse(attempt.deadlineAt) - Date.parse(attempt.startedAt)) / 1000;
  const answered = attempt.questions.filter((q) => q.answer).length;
  const blank = attempt.questions.length - answered;
  const autoFinished = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);
  const [retries, setRetries] = useState(0);
  const top = useRef<HTMLElement>(null);
  const online = useOnline();
  // Questions with a choice made but not marked yet: handing in marks them first.
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string[]>>(() => new Map());
  const onDraft = useCallback((questionId: string, response: string[] | null) => {
    setDrafts((current) => {
      if (!response && !current.has(questionId)) return current;
      const next = new Map(current);
      if (response) next.set(questionId, response);
      else next.delete(questionId);
      return next;
    });
  }, []);
  const unmarked = attempt.finished
    ? []
    : attempt.questions.filter((question) => !question.answer && drafts.has(question.id));
  const otherBlank = blank - unmarked.length;

  // A choice that is not marked lives only on this page: ask before it is lost.
  useEffect(() => {
    if (unmarked.length === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unmarked.length]);

  // Chosen but unmarked answers are marked first: a participant who skipped Mark answer still
  // gets them counted. If one is refused, the sheet stays open and the question says why.
  async function handIn() {
    if (handingIn) return;
    setDraftsFailed(false);
    if (unmarked.length > 0) {
      setMarkingDrafts(true);
      const results = await Promise.all(
        unmarked.map((question) =>
          dispatch(
            quizApi.endpoints.answer.initiate(
              { attemptId: attempt.id, questionId: question.id, response: drafts.get(question.id) ?? [] },
              { fixedCacheKey: answerKey(attempt.id, question.id) },
            ),
          )
            .unwrap()
            .then(
              () => null,
              // Recorded before, its reply lost: that answer is marked.
              (error: FetchBaseQueryError | SerializedError) => (alreadyMarked(error) ? null : question.id),
            ),
        ),
      );
      setMarkingDrafts(false);
      const failed = results.filter((id) => id !== null);
      if (failed.length > 0) {
        setConfirming(false);
        setDraftsFailed(true);
        setRefused({ questionId: failed[0]! });
        return;
      }
    }
    // Handing in a sheet the organizer has removed: re-read it, and the page says it is gone.
    finish(attempt.id)
      .unwrap()
      .catch((error: FetchBaseQueryError | SerializedError) => {
        if (errorStatus(error) === 404) reload();
      });
  }

  function focusMarkButton(questionId: string) {
    const form = document.getElementById(questionFormId(questionId));
    form?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (refused) focusMarkButton(refused.questionId);
  }, [refused]);

  function showFirstUnmarked() {
    const first = unmarked[0];
    if (!first) return;
    setConfirming(false);
    focusMarkButton(first.id);
  }

  // Time is up: hand the sheet in, as the server would. If that fails (offline, a server
  // hiccup), try again shortly instead of leaving a sheet at 0:00 without a grade. An answer still
  // on its way goes first: handed in before it lands, the sheet would refuse it.
  useEffect(() => {
    if (!timeUp || attempt.finished || autoFinished.current || marksInFlight) return;
    autoFinished.current = true;
    finish(attempt.id)
      .unwrap()
      .catch((error: FetchBaseQueryError | SerializedError) => {
        // A refusal, not a hiccup (gone, closed, not this device's sheet): re-read the sheet and
        // show what the server says. Only a lost connection or a server error is worth retrying.
        const status = errorStatus(error);
        if (typeof status === 'number' && status < 500 && status !== 408 && status !== 429) return reload();
        retryTimer.current = window.setTimeout(() => {
          autoFinished.current = false;
          setRetries((count) => count + 1);
        }, 5000);
      });
  }, [timeUp, attempt.finished, attempt.id, finish, reload, retries, marksInFlight]);
  useEffect(() => () => window.clearTimeout(retryTimer.current), []);

  // Show the grade when the sheet becomes finished. Handed in just now, focus goes to the grade too:
  // the hand-in button is gone, and a keyboard or screen reader user should hear the result.
  const openOnArrival = useRef(!attempt.finished);
  useEffect(() => {
    if (!attempt.finished) return;
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (openOnArrival.current) {
      openOnArrival.current = false;
      document.getElementById('result-title')?.focus({ preventScroll: true });
    }
  }, [attempt.finished]);

  return (
    <main className="mx-auto max-w-[46rem] sm:px-6 sm:py-10">
      <article
        ref={top}
        className="sheet min-h-dvh sm:min-h-0"
        aria-label={`Answer sheet: ${attempt.quiz.title}`}
      >
        <h1 className="sr-only">
          {attempt.finished ? 'Your result' : 'Answer sheet'}: {attempt.quiz.title}
        </h1>
        <p className="sheet-serial caps-label px-5 py-1.5 sm:px-10">
          <span>Form{attempt.quiz.code ? ` ${attempt.quiz.code}` : ''}</span>
          <span>Sheet 1/1</span>
        </p>
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b-2 border-graphite bg-sheet px-5 py-3 sm:px-10 [@media(max-height:500px)]:static">
          <div className="flex min-w-0 items-baseline gap-3">
            <Logo className="text-[1.625rem]" />
            <span className="condensed line-clamp-2 min-w-0 break-words text-graphite-soft">
              {attempt.quiz.companyName}
            </span>
          </div>
          {attempt.finished ? (
            <span className="condensed text-lg font-semibold text-form">
              {attempt.endedBy === 'time_up'
                ? 'Time is up'
                : attempt.endedBy === 'closed'
                  ? 'Quiz closed'
                  : 'Handed in'}
            </span>
          ) : (
            <div className="flex flex-none flex-col items-end gap-0.5">
              <span className="caps-label" aria-hidden="true">
                Time left
              </span>
              <Timer secondsLeft={secondsLeft} totalSeconds={total} />
            </div>
          )}
        </header>

        <dl className="grid grid-cols-2 gap-px border-b border-form-line bg-form-line sm:grid-cols-[1.3fr_1.6fr_1fr]">
          <div className="min-w-0 bg-sheet px-5 py-3 sm:px-10">
            <dt className="caps-label">Name</dt>
            <dd className="line-clamp-2 text-lg break-words">{attempt.participantName}</dd>
          </div>
          <div className="order-last col-span-2 bg-sheet px-5 py-3 sm:order-none sm:col-span-1 sm:px-6">
            <dt className="caps-label">Quiz</dt>
            <dd className="text-lg leading-snug">{attempt.quiz.title}</dd>
          </div>
          <div className="bg-sheet px-5 py-3 sm:px-6">
            <dt className="caps-label">Marked</dt>
            <dd className="condensed tabular text-lg font-semibold">
              {answered} of {attempt.questions.length}
            </dd>
          </div>
        </dl>

        {online ? null : (
          <p role="status" className="notice rounded-none px-5 py-2.5 text-sm sm:px-10">
            You are offline. Answers you already marked are safe; the rest can be marked when the connection
            is back. The timer keeps running.
          </p>
        )}

        {attempt.finished ? (
          <ResultBlock attempt={attempt} />
        ) : (
          <div className="howto">
            <span className="label">How to mark</span>
            <span className="bubble bubble-sm" data-marked aria-hidden="true">
              <span>A</span>
            </span>
            <span className="bubble bubble-sm" data-marked data-shape="square" aria-hidden="true">
              <span>B</span>
            </span>
            <span className="text-sm">
              Fill the circle, or every square that fits, then press Mark answer. Marked answers are final.
            </span>
          </div>
        )}

        <ol aria-label="Questions">
          {attempt.questions.map((question, index) => (
            <QuestionRow
              key={question.id}
              attemptId={attempt.id}
              number={index + 1}
              question={question}
              // At 0:00 answers are refused; don't offer them while the hand-in is on its way.
              locked={attempt.finished || timeUp}
              onDraft={onDraft}
            />
          ))}
        </ol>

        <footer className="border-t-2 border-graphite px-5 py-6 sm:px-10">
          <p className="imprint mb-4">
            ZDUNO answer sheet · {attempt.quiz.companyName} · Form {attempt.quiz.code ?? 'ZD-00'} ·{' '}
            {attempt.questions.length} {attempt.questions.length === 1 ? 'question' : 'questions'}
          </p>
          {attempt.finished ? (
            <div className="flex flex-wrap gap-3">
              {attempt.passed === false && attempt.quiz.code ? (
                <Link to={`/q/${attempt.quiz.code}`} className="btn btn-primary">
                  Start again
                </Link>
              ) : null}
              <Link to="/" className="btn btn-secondary">
                Join another quiz
              </Link>
            </div>
          ) : confirming && blank > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <p role="status" className="mr-auto">
                {unmarked.length > 0
                  ? `${
                      unmarked.length === 1
                        ? 'One chosen answer is not marked yet. Handing in marks it too.'
                        : `${unmarked.length} chosen answers are not marked yet. Handing in marks them too.`
                    }${
                      otherBlank > 0
                        ? ` ${otherBlank === 1 ? 'One more question is' : `${otherBlank} more questions are`} blank.`
                        : ''
                    }`
                  : `${blank === 1 ? 'One question is' : `${blank} questions are`} still blank. Blank answers score 0.`}
              </p>
              {unmarked.length > 0 ? (
                <button type="button" className="btn btn-secondary" onClick={showFirstUnmarked}>
                  Show the first unmarked answer
                </button>
              ) : null}
              <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)}>
                Keep answering
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handIn()}
                disabled={handingIn}
              >
                {handingIn ? 'Handing in…' : 'Hand in anyway'}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-graphite-soft">
                {blank ? 'Done early? Hand in the sheet to see your score.' : 'All questions are marked.'}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => (blank ? setConfirming(true) : void handIn())}
                disabled={handingIn}
              >
                {handingIn ? 'Handing in…' : 'Hand in the sheet'}
              </button>
            </div>
          )}
          {draftsFailed && !attempt.finished ? (
            <p role="alert" className="mt-3 text-sm text-pen">
              Some chosen answers could not be marked, so the sheet is not handed in yet. The question says
              why.
            </p>
          ) : finishing.error ? (
            <p role="alert" className="mt-3 text-sm text-pen">
              {sheetErrorMessage(finishing.error)}
            </p>
          ) : null}
        </footer>
      </article>
    </main>
  );
}
