/* What /api/public/* sends. A change of format there is a change here (and in test/). */

export type QuestionType = 'single' | 'multiple' | 'text';

/**
 * The ink the company prints its sheets in (DESIGN.md, "Company themes"). Older servers do not
 * send it: a missing or unknown value means the default yellow.
 */
export type Theme = 'form' | 'ink' | 'plum' | 'slate' | 'teal';

/**
 * When the participant sees marks, as the organizer set it for the quiz: at once for each answer,
 * the score at hand-in, or everything after the quiz closes. An older server does not send it: that
 * is the instant feedback it always had.
 */
export type Feedback = 'instant' | 'on_hand_in' | 'after_close';

/**
 * What the server shows of this sheet's grading right now. Decided by the server alone, from the
 * quiz's feedback, the sheet and the quiz state: the client never works it out.
 * - shown: every mark, the score and the verdict;
 * - score_only: the score and the verdict, not which answers were right;
 * - hidden: no marks at all, only what the person chose.
 */
export type Marks = 'shown' | 'score_only' | 'hidden';

export interface QuizCover {
  code: string;
  title: string;
  description: string;
  companyName: string;
  questionCount: number;
  maxScore: number;
  timeLimitSeconds: number;
  /** Share of points needed to pass, or null when the quiz is not pass/fail. */
  passPercent: number | null;
  theme?: Theme;
  feedback?: Feedback;
  /** The organizer asks for an ID next to the name, under this label ("Employee number"); null: not asked. */
  participantIdLabel?: string | null;
}

export interface SheetQuestion {
  id: string;
  position: number;
  type: QuestionType;
  prompt: string;
  points: number;
  options: { id: string; text: string }[];
  /** What the person chose, always; `correct` only while the marks are shown, null otherwise. */
  answer: { response: string[]; correct: boolean | null } | null;
}

/** An attempt as the server sends it. */
export type EndedBy = 'handed_in' | 'time_up' | 'closed';

export interface AttemptBody {
  id: string;
  participantName: string;
  /** The ID the person gave on the cover, when the quiz asks for one. */
  participantId?: string | null;
  quiz: {
    title: string;
    companyName: string;
    code: string | null;
    theme?: Theme;
    /** The label of the ID the quiz asks for; not every server sends it with the sheet. */
    participantIdLabel?: string | null;
    /** The quiz takes no new sheets any more; not every server sends it. */
    closed?: boolean;
  };
  startedAt: string;
  deadlineAt: string;
  serverTime: string;
  finished: boolean;
  finishedAt: string | null;
  /** Why the sheet ended, as the server recorded it; null while it is open. */
  endedBy: EndedBy | null;
  feedback?: Feedback;
  marks?: Marks;
  /** Null while the marks are hidden. */
  score: number | null;
  maxScore: number;
  passPercent: number | null;
  /** Decided by the server when the sheet is handed in; null before that, without a pass mark or while hidden. */
  passed: boolean | null;
  questions: SheetQuestion[];
}

/**
 * An attempt with the moment this device received it, for the timer (see useSecondsLeft). An
 * older server sends no feedback or marks: it always marked at once and showed everything.
 */
export type Attempt = Omit<AttemptBody, 'feedback' | 'marks' | 'participantId'> & {
  feedback: Feedback;
  marks: Marks;
  participantId: string | null;
  receivedAt: number;
};
