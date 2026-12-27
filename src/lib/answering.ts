import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { SerializedError } from '@reduxjs/toolkit';
import { QueryStatus, type FetchBaseQueryError } from '@reduxjs/toolkit/query';
import { answerKey, quizApi, saveKey } from '../api/quizApi';
import { alreadyMarked, errorStatus, lostConnection, saveOutcome, sheetErrorMessage } from '../api/errors';
import type { Attempt, SheetQuestion } from '../api/types';
import { savesAsYouGo } from '../lib/sheet';
import type { AppDispatch, RootState } from '../store';
import { AnswerSaver, type Failure, type SaveTrouble } from './autosave';

/*
 * The two ways a sheet takes answers, behind one interface (Answering), so the sheet and its
 * hand-in do not ask at every step which one it is:
 * - instant feedback (useInstantAnswers): a choice is marked by the server when the person presses
 *   Mark answer, and is then final;
 * - marks later (useSavedAnswers): a choice is saved by itself and can change until the hand-in.
 */

/**
 * Why chosen answers stopped the hand-in. Refused: the server turned these answers down (400,
 * such as hidden characters in a typed answer); the person has to change them. Stopped: a 429, a
 * lost connection or a server error; the choices are kept and the hand-in can simply be repeated.
 */
export type UnsentTrouble =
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
const fromSaver = (trouble: SaveTrouble): UnsentTrouble =>
  trouble.kind === 'refused'
    ? trouble
    : {
        kind: 'stopped',
        message: trouble.message,
        waiting: trouble.waiting,
        retry: trouble.failure ? RETRY_AFTER[trouble.failure] : '',
      };

/** The words that differ between the two ways. */
interface Words {
  /** "2 marked": what an answered question is called. */
  done: string;
  doneCaption: string;
  /** An answer the server does not have yet. */
  unsent: string;
  offline: string;
  /** Said after a hand-in that failed on the way. */
  safe: string;
  how: string;
}

interface Common {
  words: Words;
  /** done: the server has the answer, or is getting it; draft: chosen, but not marked. */
  stateOf: (question: SheetQuestion) => 'done' | 'draft' | 'open';
  /** Where the button under a question leads; undefined when there is nowhere to go on. */
  nextAfter: (index: number) => SheetQuestion | undefined;
  /** Chosen answers that handing in still has to mark. */
  unmarked: SheetQuestion[];
  /** Answers that live only on this page: leaving would lose them. */
  atRisk: number;
  /** An answer is on its way, and a hand-in must wait for it. */
  inFlight: boolean;
  /** Sends what the server does not have yet, and says what kept it from it; null: nothing to send. */
  sendRest: (() => Promise<UnsentTrouble | null>) | null;
  /** Time is up: what can still go before the sheet is handed in. A stable function. */
  sendAtTimeUp: () => Promise<unknown>;
}

export type Answering =
  | (Common & { kind: 'instant'; onDraft: (questionId: string, response: string[] | null) => void })
  | (Common & { kind: 'saved'; saver: AnswerSaver });

const INSTANT_WORDS: Words = {
  done: 'marked',
  doneCaption: 'Marked',
  unsent: 'chosen answer',
  offline:
    'You are offline. Answers you already marked are safe; the rest can be marked when the connection is back. The timer keeps running.',
  safe: 'Your marked answers are safe.',
  how: 'Marked answers are final.',
};

const SAVED_WORDS: Words = {
  done: 'answered',
  doneCaption: 'Answered',
  unsent: 'unsaved answer',
  offline:
    'You are offline. Saved answers are safe; your changes are saved when the connection is back. The timer keeps running.',
  safe: 'Your saved answers are safe.',
  how: 'Each answer is saved by itself, and you can change it until you hand in.',
};

const nothingToSend = () => Promise.resolve();

function useInstantAnswers(attempt: Attempt): Answering {
  const dispatch = useDispatch<AppDispatch>();
  // Questions with a choice made but not marked yet; handing in marks them first.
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
  // An answer on its way to the server: at 0:00 the hand-in waits for it, or it would be lost.
  // Every answer is keyed by answerKey, so the keys say which sheet it belongs to.
  const inFlight = useSelector((state: RootState) =>
    Object.entries(state.quizApi.mutations).some(
      ([key, mutation]) =>
        key.startsWith(answerKey(attempt.id, '')) && mutation?.status === QueryStatus.pending,
    ),
  );
  const unmarked = attempt.finished
    ? []
    : attempt.questions.filter((question) => !question.answer && drafts.has(question.id));
  const open = (question: SheetQuestion) => !question.answer;

  /**
   * Marks the chosen but unmarked answers, one at a time: a long sheet must not spend the sheet's
   * request budget (PER_SHEET on the server) in one burst, and a 429 or a lost connection stops
   * the rest instead of failing every one of them. A refused answer (400) does not stop the others.
   */
  async function markDrafts(): Promise<UnsentTrouble | null> {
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

  return {
    kind: 'instant',
    words: INSTANT_WORDS,
    stateOf: (question) => (question.answer ? 'done' : drafts.has(question.id) ? 'draft' : 'open'),
    // The next question without a mark, from the start again after the last one.
    nextAfter: (index) => attempt.questions.slice(index + 1).find(open) ?? attempt.questions.find(open),
    unmarked,
    atRisk: unmarked.length,
    inFlight,
    sendRest: unmarked.length > 0 ? markDrafts : null,
    sendAtTimeUp: nothingToSend,
    onDraft,
  };
}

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

function useSavedAnswers(attempt: Attempt, online: boolean): Answering {
  const saver = useAnswerSaver(attempt);
  useSyncExternalStore(saver.subscribe, saver.getVersion);
  const active = savesAsYouGo(attempt.feedback) && !attempt.finished;
  // The connection is back: answers that could not be saved go again.
  useEffect(() => {
    if (online && active) void saver.retry();
  }, [online, active, saver]);
  // The server takes what still waits to be saved in its grace seconds.
  const saveAll = useCallback(() => saver.saveAll(), [saver]);

  return {
    kind: 'saved',
    words: SAVED_WORDS,
    // An answer counts as given once chosen; the server has it, or is getting it.
    stateOf: (question) => (saver.chosen(question.id).length > 0 ? 'done' : 'open'),
    nextAfter: (index) => attempt.questions[index + 1],
    unmarked: [],
    atRisk: attempt.finished ? 0 : saver.unsavedCount(),
    inFlight: false,
    sendRest: async () => {
      const trouble = await saver.saveAll();
      return trouble && fromSaver(trouble);
    },
    sendAtTimeUp: saveAll,
    saver,
  };
}

/** How this sheet takes answers; the quiz's feedback is fixed once it is published. */
export function useAnswering(attempt: Attempt, online: boolean): Answering {
  const instant = useInstantAnswers(attempt);
  const saved = useSavedAnswers(attempt, online);
  return savesAsYouGo(attempt.feedback) ? saved : instant;
}
