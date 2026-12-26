import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { SerializedError } from '@reduxjs/toolkit';
import { QueryStatus, type FetchBaseQueryError } from '@reduxjs/toolkit/query';
import {
  alreadyMarked,
  answerKey,
  errorStatus,
  lostConnection,
  quizApi,
  saveKey,
  saveOutcome,
  savesAsYouGo,
  sheetErrorMessage,
  useFinishMutation,
  useGetAttemptQuery,
  type Attempt,
} from '../api/quizApi';
import { AnswerList } from '../components/AnswerList';
import { DeleteSheet, type DeleteOutcome } from '../components/DeleteSheet';
import { QuestionRow } from '../components/QuestionRow';
import { ResultBlock } from '../components/ResultBlock';
import { SavedQuestionRow } from '../components/SavedQuestionRow';
import { Steps } from '../components/Steps';
import { Timer } from '../components/Timer';
import { findAttempt, forgetAttempt, markFinished } from '../lib/attempts';
import { AnswerSaver, type Failure, type SaveTrouble } from '../lib/autosave';
import { useOnline } from '../lib/online';
import { questionFormId, questionTitleId } from '../lib/sheet';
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
  // The participant deleted the sheet here. From then on it is not read again: without its token
  // a re-read would only count as a wrong token on the server.
  const [deleted, setDeleted] = useState<DeleteOutcome | null>(null);
  const {
    data: attempt,
    error,
    isFetching,
    refetch,
  } = useGetAttemptQuery(attemptId, { skip: !known || deleted !== null, refetchOnReconnect: true });
  const gone = known && !deleted && errorStatus(error) === 404;
  useTheme(gone || deleted ? undefined : attempt?.quiz.theme);
  useDocumentTitle(deleted ? 'Sheet deleted · ZDUNO' : undefined);

  // The server no longer has this sheet (removed by the organizer, or the quiz was deleted):
  // stop offering it on the cover.
  useEffect(() => {
    if (gone) forgetAttempt(attemptId);
  }, [gone, attemptId]);
  // Handed in: a shared device keeps it for a short while only, or a week while the marks are
  // hidden until the quiz closes.
  const finished = Boolean(attempt?.finished);
  const awaitingMarks = attempt?.marks === 'hidden';
  useEffect(() => {
    if (finished) markFinished(attemptId, awaitingMarks);
  }, [finished, awaitingMarks, attemptId]);

  if (deleted === 'deleted') {
    return (
      <MessageSheet title="Your sheet is deleted" focusTitle>
        Your name, answers and score are erased from ZDUNO. The organizer no longer sees this sheet, and this
        device has forgotten it.
      </MessageSheet>
    );
  }
  if (deleted === 'gone') {
    return (
      <MessageSheet title="This sheet is no longer on ZDUNO" focusTitle>
        There was nothing left to delete: the sheet was deleted before, or the organizer removed it. This
        device has forgotten it too.
      </MessageSheet>
    );
  }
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
  if (attempt) return <Sheet attempt={attempt} reload={() => void refetch()} onDeleted={setDeleted} />;
  if (error) {
    return (
      <MessageSheet
        title="Could not load your sheet"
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
        {sheetErrorMessage(error)}
      </MessageSheet>
    );
  }
  return <MessageSheet title="Loading your sheet…" busy />;
}

/**
 * Why chosen answers stopped the hand-in. Refused: the server turned these answers down (400,
 * such as hidden characters in a typed answer); the person has to change them. Stopped: a 429, a
 * lost connection or a server error; the choices are kept and the hand-in can simply be repeated.
 */
type DraftTrouble =
  | { kind: 'refused'; questionIds: string[] }
  | {
      kind: 'stopped';
      message: string;
      waiting: number;
      retry: '' | ' after the wait' | ' when the connection is back';
    };

const RETRY_AFTER: Record<Failure, '' | ' after the wait' | ' when the connection is back'> = {
  limit: ' after the wait',
  network: ' when the connection is back',
  server: '',
};

/** The saver's trouble in the words of the hand-in. */
const fromSaver = (trouble: SaveTrouble): DraftTrouble =>
  trouble.kind === 'refused'
    ? trouble
    : {
        kind: 'stopped',
        message: trouble.message,
        waiting: trouble.waiting,
        retry: trouble.failure ? RETRY_AFTER[trouble.failure] : '',
      };

/** "Question 3", "Questions 2 and 5", "Questions 1, 4 and 6". */
function questionNumbers(numbers: number[]): string {
  if (numbers.length === 1) return `Question ${numbers[0]}`;
  return `Questions ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

function focusMarkButton(questionId: string) {
  const form = document.getElementById(questionFormId(questionId));
  form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
}

/**
 * A refused answer is fixed in its field: the typed line, or the Mark answer button of a choice
 * (the chosen option where answers are saved as you go: there is no button).
 */
function focusRefused(questionId: string) {
  const form = document.getElementById(questionFormId(questionId));
  const line = form?.querySelector<HTMLInputElement>('input:not([type="radio"]):not([type="checkbox"])');
  const option = form?.querySelector<HTMLInputElement>('input:checked') ?? form?.querySelector('input');
  const target = line ?? (form?.querySelector('button[type="submit"]') ? undefined : option);
  if (!target) return focusMarkButton(questionId);
  target.focus();
}

const HOW_IT_WORKS = {
  instant: 'Marked answers are final.',
  saved: 'Each answer is saved by itself, and you can change it until you hand in.',
};

const DONE_EARLY = {
  instant: ['Done early? Hand in the sheet to see your score.', 'All questions are marked.'],
  on_hand_in: [
    'Done early? Hand in the sheet to see your score.',
    'All questions are answered. Hand in the sheet to see your score.',
  ],
  after_close: [
    'Done early? Hand in the sheet. Your marks appear after the organizer closes the quiz.',
    'All questions are answered. Your marks appear after the organizer closes the quiz.',
  ],
} as const;

/**
 * The saver of a sheet that is marked later: one per sheet, sending through quizApi with the
 * sheet's token. An empty answer clears what the server holds.
 */
function useAnswerSaver(attempt: Attempt) {
  const dispatch = useDispatch<AppDispatch>();
  const [saver] = useState(() => {
    const created = new AnswerSaver(async (questionId, response) => {
      const fixedCacheKey = saveKey(attempt.id, questionId);
      const request =
        response.length > 0
          ? dispatch(
              quizApi.endpoints.saveAnswer.initiate(
                { attemptId: attempt.id, questionId, response },
                { fixedCacheKey },
              ),
            )
          : dispatch(
              quizApi.endpoints.clearAnswer.initiate(
                { attemptId: attempt.id, questionId },
                { fixedCacheKey },
              ),
            );
      const error = await request.unwrap().then(
        () => undefined,
        (failure: FetchBaseQueryError | SerializedError) => failure,
      );
      return saveOutcome(error, response.length === 0);
    });
    created.sync(attempt.questions);
    return created;
  });
  // A re-read (another tab, the connection back) brings what the server holds now.
  useEffect(() => saver.sync(attempt.questions), [saver, attempt.questions]);
  // Handed in or closed: nothing more is sent. Leaving the page sends what waits for a pause.
  useEffect(() => {
    if (attempt.finished) saver.stop();
  }, [saver, attempt.finished]);
  useEffect(() => () => saver.leave(), [saver]);
  return saver;
}

/** Where focus goes next: a question (shown first), or the hand-in button. */
type Refocus = { questionId: string; on: 'title' | 'mark' | 'field' } | { handIn: true };

function Sheet({
  attempt,
  reload,
  onDeleted,
}: {
  attempt: Attempt;
  reload: () => void;
  onDeleted: (outcome: DeleteOutcome) => void;
}) {
  const dispatch = useDispatch<AppDispatch>();
  const [finish, finishing] = useFinishMutation();
  // The quiz marks later: answers are saved as they are chosen, with no Mark answer.
  const saving = savesAsYouGo(attempt.feedback);
  const saver = useAnswerSaver(attempt);
  useSyncExternalStore(saver.subscribe, saver.getVersion);
  // Chosen answers are being marked (or saved) on the way to handing in.
  const [markingDrafts, setMarkingDrafts] = useState(false);
  const [trouble, setTrouble] = useState<DraftTrouble | null>(null);
  // Where focus goes after the hand-in stopped: the first refused question, or the hand-in button
  // to try again. A new object each time, so the same place takes focus again after a second stop.
  const [refocus, setRefocus] = useState<Refocus | null>(null);
  // The question on screen. A sheet opened again goes on at the first question without an answer.
  const [current, setCurrent] = useState(() =>
    Math.max(
      0,
      attempt.questions.findIndex((question) => !question.answer),
    ),
  );
  const handInRef = useRef<HTMLButtonElement>(null);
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
  const hiddenMarks = attempt.marks === 'hidden';
  useDocumentTitle(
    attempt.finished
      ? `${hiddenMarks ? 'Handed in' : 'Your result'} · ${name}`
      : `${tabTimeLeft(secondsLeft)} left · ${name}`,
  );
  // Saved as you go, an answer counts as given once chosen; the server has it, or is getting it.
  const answered =
    saving && !attempt.finished
      ? attempt.questions.filter((q) => saver.chosen(q.id).length > 0).length
      : attempt.questions.filter((q) => q.answer).length;
  const blank = attempt.questions.length - answered;
  const autoFinished = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);
  const [retries, setRetries] = useState(0);
  const top = useRef<HTMLElement>(null);
  const online = useOnline();
  // Instant feedback: questions with a choice made but not marked yet; handing in marks them first.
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
  const unmarked =
    attempt.finished || saving
      ? []
      : attempt.questions.filter((question) => !question.answer && drafts.has(question.id));
  const otherBlank = blank - unmarked.length;
  // Not yet with the server: unmarked choices, or answers not saved yet.
  const atRisk = saving ? (attempt.finished ? 0 : saver.unsavedCount()) : unmarked.length;

  // A choice the server does not have lives only on this page: ask before it is lost.
  useEffect(() => {
    if (atRisk === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [atRisk]);

  // The connection is back: answers that could not be saved go again.
  useEffect(() => {
    if (online && saving && !attempt.finished) void saver.retry();
  }, [online, saving, attempt.finished, saver]);

  /** Shows a question and moves focus to it, so a screen reader reads what is on screen now. */
  function goTo(questionId: string, on: 'title' | 'mark' | 'field' = 'title') {
    setCurrent(attempt.questions.findIndex((question) => question.id === questionId));
    setRefocus({ questionId, on });
  }

  /**
   * Marks the chosen but unmarked answers, one at a time: a long sheet must not spend the sheet's
   * request budget (PER_SHEET on the server) in one burst, and a 429 or a lost connection stops
   * the rest instead of failing every one of them. A refused answer (400) does not stop the others.
   */
  async function markDrafts(): Promise<DraftTrouble | null> {
    const refusedIds: string[] = [];
    let marked = 0;
    for (const question of unmarked) {
      const error = await dispatch(
        quizApi.endpoints.answer.initiate(
          { attemptId: attempt.id, questionId: question.id, response: drafts.get(question.id) ?? [] },
          { fixedCacheKey: answerKey(attempt.id, question.id) },
        ),
      )
        .unwrap()
        .then(
          () => undefined,
          (failure: FetchBaseQueryError | SerializedError) => failure,
        );
      // Recorded before, its reply lost: that answer is marked.
      if (!error || alreadyMarked(error)) {
        marked += 1;
        continue;
      }
      const status = errorStatus(error);
      if (status === 400) {
        refusedIds.push(question.id);
        continue;
      }
      // Time up, a closed quiz, a sheet handed in elsewhere or gone: the answer re-reads the sheet
      // (quizApi), and the result or "no longer available" takes the place of this message.
      return {
        kind: 'stopped',
        message: sheetErrorMessage(error),
        waiting: unmarked.length - marked,
        retry:
          status === 429 ? ' after the wait' : lostConnection(error) ? ' when the connection is back' : '',
      };
    }
    return refusedIds.length > 0 ? { kind: 'refused', questionIds: refusedIds } : null;
  }

  // Chosen but unmarked answers are marked first: a participant who skipped Mark answer still
  // gets them counted. Saved as you go, what is not saved yet goes first. If one is refused, the
  // sheet stays open and the question says why.
  async function handIn() {
    if (handingIn) return;
    setTrouble(null);
    if (saving || unmarked.length > 0) {
      setMarkingDrafts(true);
      const saved = saving ? await saver.saveAll() : null;
      const found = saving ? saved && fromSaver(saved) : await markDrafts();
      setMarkingDrafts(false);
      if (found) {
        setConfirming(false);
        setTrouble(found);
        if (found.kind === 'refused') goTo(found.questionIds[0]!, 'field');
        else setRefocus({ handIn: true });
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

  useEffect(() => {
    if (!refocus) return;
    if ('handIn' in refocus) handInRef.current?.focus();
    else if (refocus.on === 'mark') focusMarkButton(refocus.questionId);
    else if (refocus.on === 'field') focusRefused(refocus.questionId);
    else document.getElementById(questionTitleId(refocus.questionId))?.focus();
  }, [refocus]);

  const numberOf = (questionId: string) => attempt.questions.findIndex((q) => q.id === questionId) + 1;

  function showFirstUnmarked() {
    const first = unmarked[0];
    if (!first) return;
    setConfirming(false);
    goTo(first.id, 'mark');
  }

  const isDone = (question: Attempt['questions'][number]) =>
    saving ? saver.chosen(question.id).length > 0 : question.answer !== null;

  // The button under a question goes on: marked as you go, to the next question without a mark
  // (from the start again after the last one); saved as you go, simply to the next one.
  function nextFrom(index: number) {
    const later = attempt.questions.slice(index + 1);
    const following = saving
      ? later[0]
      : (later.find((question) => !isDone(question)) ??
        attempt.questions.find((question) => !isDone(question)));
    return following && (() => goTo(following.id));
  }

  // Time is up: hand the sheet in, as the server would. If that fails (offline, a server
  // hiccup), try again shortly instead of leaving a sheet at 0:00 without a grade. An answer still
  // on its way goes first: handed in before it lands, the sheet would refuse it. Saved as you go,
  // what still waits to be saved goes first too (the server takes it in its grace seconds); the
  // sheet is handed in whatever came of it.
  useEffect(() => {
    if (!timeUp || attempt.finished || autoFinished.current || marksInFlight) return;
    autoFinished.current = true;
    void (saving ? saver.saveAll() : Promise.resolve()).then(() =>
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
        }),
    );
  }, [timeUp, attempt.finished, attempt.id, finish, reload, retries, marksInFlight, saving, saver]);
  useEffect(() => () => window.clearTimeout(retryTimer.current), []);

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

  const answersWord = saving ? 'unsaved answer' : 'chosen answer';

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
            {saving
              ? 'You are offline. Saved answers are safe; your changes are saved when the connection is back. The timer keeps running.'
              : 'You are offline. Answers you already marked are safe; the rest can be marked when the connection is back. The timer keeps running.'}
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
                  state: isDone(question) ? 'done' : drafts.has(question.id) ? 'draft' : 'open',
                }))}
                current={current}
                doneWord={saving ? 'answered' : 'marked'}
                onGo={(index) => goTo(attempt.questions[index]!.id)}
              />
            ) : null}
            <ol aria-label="Questions" className="flex flex-1 flex-col">
              {attempt.questions.map((question, index) =>
                saving ? (
                  <SavedQuestionRow
                    key={question.id}
                    question={question}
                    current={index === current}
                    locked={timeUp}
                    next={nextFrom(index)}
                    saver={saver}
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
                    onDraft={onDraft}
                  />
                ),
              )}
            </ol>
          </>
        )}

        <footer className="mt-3">
          {attempt.finished ? (
            <div className="mt-4 grid gap-3">
              {attempt.passed === false && attempt.quiz.code ? (
                <Link to={`/q/${attempt.quiz.code}`} className="btn btn-primary btn-big">
                  Start again
                </Link>
              ) : null}
              <Link
                to="/"
                className={`btn btn-big ${attempt.passed === false && attempt.quiz.code ? 'btn-secondary' : 'btn-primary'}`}
              >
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
          ) : confirming && blank > 0 ? (
            <div className="notice grid gap-3">
              <p role="status">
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
                <button
                  type="button"
                  className="btn btn-secondary whitespace-normal"
                  onClick={showFirstUnmarked}
                >
                  Show the first unmarked answer
                </button>
              ) : null}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="btn btn-primary flex-1"
                  onClick={() => void handIn()}
                  disabled={handingIn}
                >
                  {handingIn ? 'Handing in…' : 'Hand in anyway'}
                </button>
                <button type="button" className="btn btn-quiet flex-1" onClick={() => setConfirming(false)}>
                  Keep answering
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                ref={handInRef}
                type="button"
                className={`btn ${blank ? 'btn-quiet w-full' : 'btn-primary btn-big'}`}
                onClick={() => (blank ? setConfirming(true) : void handIn())}
                disabled={handingIn}
              >
                {handingIn ? 'Handing in…' : 'Hand in the sheet'}
              </button>
              <p className="mt-1 text-center text-small text-ink-soft">
                {DONE_EARLY[attempt.feedback][blank ? 0 : 1]}
              </p>
            </>
          )}
          {trouble?.kind === 'refused' && !attempt.finished ? (
            <div className="notice mt-3">
              <p role="alert" className="font-medium text-wrong">
                {questionNumbers(trouble.questionIds.map(numberOf))} could not be{' '}
                {saving ? 'saved' : 'marked'}, so the sheet is not handed in yet. Change or clear{' '}
                {trouble.questionIds.length === 1 ? 'that answer' : 'those answers'} as the question says,
                then hand in again.
              </p>
              <button
                type="button"
                className="btn btn-quiet -mx-3"
                onClick={() => goTo(trouble.questionIds[0]!, 'field')}
              >
                Go to question {numberOf(trouble.questionIds[0]!)}
              </button>
            </div>
          ) : trouble?.kind === 'stopped' && !attempt.finished ? (
            <p role="alert" className="notice mt-3 font-medium text-wrong">
              {trouble.message} The sheet is not handed in yet, and{' '}
              {trouble.waiting === 1
                ? `your ${answersWord} is kept`
                : `your ${trouble.waiting} ${answersWord}s are kept`}
              : press Hand in the sheet again{trouble.retry}.
            </p>
          ) : finishing.error && !attempt.finished ? (
            <p role="alert" className="notice mt-3 font-medium text-wrong">
              {sheetErrorMessage(finishing.error)}
              {errorStatus(finishing.error) === 429 || lostConnection(finishing.error)
                ? saving
                  ? ' Your saved answers are safe.'
                  : ' Your marked answers are safe.'
                : ''}
            </p>
          ) : null}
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
            <dt className="caption">{saving ? 'Answered' : 'Marked'}</dt>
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
        {attempt.finished ? null : (
          <p className="mt-3 text-small text-ink-soft">
            {saving ? HOW_IT_WORKS.saved : HOW_IT_WORKS.instant}
          </p>
        )}
      </article>
    </main>
  );
}
