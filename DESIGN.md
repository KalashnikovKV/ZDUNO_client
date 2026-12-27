# ZDUNO design: the filled circle

Shared by the participant app (`ZDUNO_client`) and the organizer panel (`ZDUNO_server_client`). The files `src/styles/zduno.css` and `src/ui/{Logo,Mark,CodeBoxes,Field}.tsx` are identical in both repositories: a change in one is carried over to the other.

## The idea

ZDUNO is quizzes and knowledge checks for companies. There is one main action: a person picks an answer and fills in a circle. So the circle is the only recurring motif, and everything around it is quiet:

- the last letter of the logo;
- an answer option;
- a character of the code;
- the status of a quiz, a mark in the results table, the share of correct answers.

The second decision: the company colour fills the whole participant screen and the projector. People see their company, not the service.

## Colours

| Token                            | Light theme             | What it is for                                                          |
| -------------------------------- | ----------------------- | ----------------------------------------------------------------------- |
| `ground` / `on-ground`           | `#FFC72C` / `#1F2742`   | the company colour and the text on it; the company colour is never text |
| `page`, `surface`                | `#FFFFFF`               | the page and what lies on it                                            |
| `ink`, `ink-soft`                | `#1F2742`, `#59617A`    | primary and secondary text                                              |
| `edge`                           | `#7C849B`               | the border of a field and of an empty circle (≥ 3:1)                    |
| `line`, `tint`                   | `#DDE0E8`, `#ECEEF4`    | dividers and backings; never the border of a field                      |
| `highlight`                      | a pale company colour   | where to look first: the hardest question                               |
| `mark` / `on-mark`               | `#1F2742` / `#FFFFFF`   | a filled circle and the primary button                                  |
| `correct`, `wrong`, `wrong-tint` | `#0B7A53`, `#B8291C`    | the server's decision and errors; nowhere else                          |
| `correct-fill`, `wrong-fill`     | the same in both themes | the fill under a white sign                                             |

Correct and wrong never differ by colour alone: there is always a tick or a cross and words next to it.

### Where the company colour is used

- `.ground` is a part of a page on the company colour (the band of a live quiz, the phone preview). Inside it the tokens are always the light ones, even in the dark theme.
- `.stage` is a whole screen (participant, projector, sign-in to the panel). In the light theme it has the company colour; in the dark theme it is dark blue and the company colour stays in the circles and buttons, so a phone does not dazzle at night.
- The rest of the panel is white. There the company colour marks the current menu item, the open question and whatever is live now.

### Company themes

The owner picks a colour in the panel, the server keeps it with the company, and the front-ends set `data-theme` on `<html>`. The values in the API have stayed as they were.

| Value in the API | Name in the panel | Colour    |
| ---------------- | ----------------- | --------- |
| `form`           | Yellow            | `#FFC72C` |
| `ink`            | Sky               | `#7CC8FF` |
| `plum`           | Lilac             | `#C9B5FF` |
| `slate`          | Grey              | `#C3CDDD` |
| `teal`           | Mint              | `#6FDDB0` |

Only `--color-ground` and `--color-highlight` change. Every colour keeps at least 7:1 with the text on it. An arbitrary company colour is not accepted yet: nobody has checked its contrast. For a new colour, run `docs/contrast.mjs` first, then add a row here and a block to `zduno.css`. A theme needs no inline styles, so the CSP stays strict.

## Dark theme

The page is `#141A2E`, surfaces are `#232B47`, filled circles and primary buttons take the company colour. By default it follows the device setting; in the panel one can choose System, Light or Dark (Account), and the choice sets `data-mode` on `<html>`.

- The dark tokens are written once: `@custom-variant dark` in `zduno.css` responds both to the device setting and to `data-mode="dark"`.
- Paper always gets the light colours: the dark variant applies to `screen` only.
- Colours only through tokens (`bg-page`, `text-ink`, `border-line`…). A hard-coded `#fff` or `black` in the markup breaks the dark theme. The exceptions are the panel's side menu and the projector strip: they are always dark.
- A QR code is always dark on white: phone cameras cannot read an inverted code.

## Typeface

One: **Rubik Variable** (`@fontsource-variable/rubik`, Cyrillic included). Its rounded corners echo the circle. Differences come from size and weight, not from a second typeface.

| Token          | Size                        | Where                            |
| -------------- | --------------------------- | -------------------------------- |
| `text-small`   | 0.875 rem                   | captions, hints, secondary lines |
| `text-label`   | 1 rem                       | `.label`                         |
| `text-heading` | 1.5 rem                     | section heading (h2)             |
| `text-title`   | clamp(2.125 rem … 2.75 rem) | `h1`, weight 700                 |
| `text-score`   | 3.25 rem                    | the final score                  |

Sentence case everywhere. No all-caps labels, no monospaced "technical" text and no chains joined with "·": parts of a line are separated by a comma. Numbers that are compared or that change are `tabular`.

## Shapes and what they mean

- **A circle** is one answer out of several. **A rounded square** (`data-shape='square'`) means several can be marked.
- **Filled** is chosen. In the organizer's editor a filled circle means the correct answer.
- **Dashed** is nothing there yet: a draft, a question without an answer.
- **With a cross** is a wrong answer.
- Buttons and fields are pills, large blocks have corners of 1.5–1.75 rem. There are no shadows.

## Classes

All classes live in `src/styles/zduno.css`; the markup gets no one-off colours or shadows.

| Class                                                     | What it is                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `.ground`, `.stage`                                       | a part of a page and a whole screen on the company colour                                               |
| `.card`                                                   | a surface with a thin border: a dialog, a list                                                          |
| `.label`, `.caption`                                      | the label of a field; the name of a fact or a small line                                                |
| `.table-head`                                             | the header row of a table                                                                               |
| `.input`, `.input-big`                                    | a field; the field a screen exists for                                                                  |
| `.btn` + `-primary` / `-secondary` / `-quiet` / `-danger` | buttons; `-big` is the main button of a phone screen. A disabled primary is an outline, not a grey slab |
| `.bubble`                                                 | the circle of an option (`data-marked`, `data-shape='square'`)                                          |
| `.code`                                                   | the six circles of a code (`data-line` for a single row; `data-filled`, `data-active` on characters)    |
| `.notice`, `.notice[data-tone='error']`                   | a message and an error                                                                                  |
| `.q-num`                                                  | the number of a question                                                                                |

The panel also has `src/styles/panel.css`: the menu, the band of a live quiz (`.band`), filters (`.pill`, `.segments`), status (`.status`), a mark in the table (`.dot`), the share of correct answers (`.cell-scale`), the list of questions (`.question-link`). The projector is `present.css`, print is `print.css`. The participant app has `sheet.css` and `result.css`.

## Screens

- **A participant sees one question at a time.** All questions stay in the page (`hidden`), so nothing chosen is lost; the numbers at the top show which questions have an answer and lead to any of them.
- **A participant is never shown the correct answer**, neither after answering nor in the result. They see their own answer and the server's decision. Only the organizer has the key.
- **The editor on a wide screen** is a list of questions, one open question and a phone preview (from 80 rem). On a phone the questions follow each other, and Save and Publish stay at the bottom of the screen.
- **Results** have a column per question if the screen is at least 72 rem wide and there are no more than 12 questions; otherwise a row of small circles. The hardest question is highlighted.

## Fields and errors

- A field is `Field` from `src/ui/Field.tsx`: a `.label` above, a hint or an error below. `Field` itself connects the input with the text (`aria-describedby`) and sets `aria-invalid`.
- An error is written under its field in the `wrong` colour and in our own words ("Fill this in.", "Enter an email like name@company.com."). Browser hints are not used: forms have `noValidate`, are checked before sending, and the first field with an error gets the focus. In the panel this is `useFormCheck()`.
- An error goes away when the person edits that field, not on any keystroke elsewhere.
- A password can be shown with the Show button next to the field (`PasswordInput` in the panel).
- An action with consequences goes through `ConfirmDialog`: a question as the title, what will happen, and a button with a verb ("Remove sheet", "Delete quiz"). Something small that can be undone before saving happens at once, but with "Undo" in the message.
- If the pressed button has moved or disappeared with its element, the focus goes to a sensible place nearby, not to the start of the page.
- Hover highlighting is for a mouse only (`@media (hover: hover)`).

## Motion

Only in response to an action, once, no longer than 300 ms: a circle fills from its centre (200 ms), a status fills when it changes. The caret in the code blinks a few times and stays visible. The exception is the three loading circles: they repeat while we wait for the server. With `prefers-reduced-motion` everything is in its final state at once.

## Contrast

Checked by a script: `node docs/contrast.mjs`. It reads the tokens straight from `zduno.css` and checks every pair in the light and the dark theme, on the page, on `.ground` and on `.stage`, for all five colours.

- Text has at least 4.5:1, `on-ground` on the company colour at least 7:1.
- Borders of fields and empty circles have at least 3:1 (WCAG 1.4.11).
- Focus is a solid 3 px outline in `ink`. A heading that is focused only from code (`tabindex="-1"`) gets a dotted one.

## Copy

We write with a verb and with what is going to happen: "Mark answer", "Publish", "Download CSV". An error says what happened and what to do, without apologies. An empty screen suggests an action. The interface is in English.

## What we deliberately do not do

Imitation of paper (ruled lines, stamps, handwritten marks), a set of identical cards with a grey shadow, gradients, all-caps labels above every heading, monospaced captions, "→" arrows in buttons, a second "brand" colour next to the company's.
