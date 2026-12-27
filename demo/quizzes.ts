import type { Feedback, QuestionType, Theme } from '../src/api/types';

/*
 * The quizzes of the demo, with their keys. Written for it and used nowhere else: no question of a
 * real quiz or template belongs here, because the demo is public and its bundle holds the answers.
 */

export interface DemoQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  options: { id: string; text: string }[];
  /** Option ids, or the accepted texts. */
  key: string[];
}

export interface DemoQuiz {
  code: string;
  title: string;
  description: string;
  companyName: string;
  theme: Theme;
  timeLimitSeconds: number;
  passPercent: number | null;
  feedback: Feedback;
  participantIdLabel: string | null;
  /** What the demo's own list says about it. */
  hint: string;
  questions: DemoQuestion[];
}

const choice =
  (type: 'single' | 'multiple') =>
  (prompt: string, texts: string[], correct: number[]): Omit<DemoQuestion, 'id'> => ({
    type,
    prompt,
    points: 1,
    options: texts.map((text, index) => ({ id: `o${index + 1}`, text })),
    key: correct.map((index) => `o${index + 1}`),
  });
const single = (prompt: string, texts: string[], correct: number) =>
  choice('single')(prompt, texts, [correct]);
const multiple = choice('multiple');
const typed = (prompt: string, key: string[]): Omit<DemoQuestion, 'id'> => ({
  type: 'text',
  prompt,
  points: 1,
  options: [],
  key,
});
const numbered = (questions: Omit<DemoQuestion, 'id'>[]): DemoQuestion[] =>
  questions.map((question, index) => ({ id: `q${index + 1}`, ...question }));

export const DEMO_QUIZZES: readonly DemoQuiz[] = [
  {
    code: 'CAFE24',
    title: 'First week behind the bar',
    description: 'Coffee basics for new baristas.',
    companyName: 'Demo Café',
    theme: 'teal',
    timeLimitSeconds: 300,
    passPercent: null,
    feedback: 'instant',
    participantIdLabel: null,
    hint: 'A mark after each answer',
    questions: numbered([
      single('Which drink is espresso with hot water added?', ['Americano', 'Flat white', 'Mocha'], 0),
      multiple(
        'Which of these drinks contain milk?',
        ['Cappuccino', 'Espresso', 'Latte', 'Flat white'],
        [0, 2, 3],
      ),
      typed('One word: what do you call the foam on top of a fresh espresso?', ['crema']),
      single(
        'The espresso runs out in ten seconds and tastes sour. What do you change first?',
        ['Grind finer', 'Grind coarser', 'Use a bigger cup'],
        0,
      ),
      single(
        'When do you clean the steam wand?',
        ['Once a day', 'After every use', 'When it stops working'],
        1,
      ),
    ]),
  },
  {
    code: 'TEAM24',
    title: 'Planet Earth, five questions',
    description: 'A short break for the whole team.',
    companyName: 'Demo Studio',
    theme: 'plum',
    timeLimitSeconds: 240,
    passPercent: null,
    feedback: 'on_hand_in',
    participantIdLabel: null,
    hint: 'The score when you hand in',
    questions: numbered([
      single('Which ocean is the largest?', ['Atlantic', 'Indian', 'Pacific', 'Arctic'], 2),
      multiple('Which of these countries lie in South America?', ['Peru', 'Kenya', 'Chile', 'Nepal'], [0, 2]),
      typed('What is the capital of Japan?', ['Tokyo']),
      single('What is the longest mountain range on land?', ['Alps', 'Andes', 'Himalayas'], 1),
      single('How many continents touch the equator on land?', ['Two', 'Three', 'Four'], 1),
    ]),
  },
  {
    code: 'SAFE24',
    title: 'Warehouse rules',
    description:
      'A test with a pass mark. In this demo the quiz counts as closed 30 seconds after you hand in: reload your sheet then to see the marks.',
    companyName: 'Demo Logistics',
    theme: 'ink',
    timeLimitSeconds: 300,
    passPercent: 75,
    feedback: 'after_close',
    participantIdLabel: 'Employee number',
    hint: 'Marks after the quiz closes',
    questions: numbered([
      single(
        'A forklift is coming towards you in the aisle. What do you do?',
        ['Walk past it quickly', 'Step aside and wait until the driver sees you', 'Wave and keep walking'],
        1,
      ),
      multiple(
        'What do you check before you lift a box by hand?',
        ['Its weight', 'That the way is clear', 'The colour of the label'],
        [0, 1],
      ),
      single(
        'You see a spill on the floor. What comes first?',
        ['Finish your order', 'Mark the place and tell the shift lead', 'Leave it for the cleaners'],
        1,
      ),
      typed('Fill in the word: heavy boxes go on the … shelf.', ['bottom', 'lowest', 'lower']),
    ]),
  },
];
