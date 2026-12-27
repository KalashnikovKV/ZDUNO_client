<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
  <img src="docs/logo.png" alt="ZDUNO" width="220">
</picture>

### Participant app

Type the code, answer the questions, see the result.<br>
From a phone, without an account.

**[Open the demo](https://kalashnikovkv.github.io/ZDUNO_client/)** · three quizzes on made-up data, no server

[![CI](https://github.com/KalashnikovKV/ZDUNO_client/actions/workflows/ci.yml/badge.svg)](https://github.com/KalashnikovKV/ZDUNO_client/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-1F2742?logo=react&logoColor=white)
![RTK Query](https://img.shields.io/badge/RTK_Query-2.17-1F2742?logo=redux&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-1F2742?logo=vite&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-1F2742?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/tests-156_passing-0B7A53)
![npm audit](https://img.shields.io/badge/npm_audit-0_vulnerabilities-0B7A53)

[Features](#features) · [Getting started](#getting-started) · [Design](#design-the-filled-circle) · [Security](#security) · [Development](#development)

</div>

<p align="center">
  <img src="docs/hero.png" alt="Five screens: the quiz code, the cover, a question, an answer with the server's mark and the result, all on the company colour" width="900">
</p>

ZDUNO is quizzes and knowledge checks for companies: onboarding, workplace safety, a Friday trivia round. The organizer shows a code on the screen, and participants open the quiz here.

| Repository                                                                    | Role                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **`ZDUNO_client`**, you are here                                              | participant app                                                          |
| [`ZDUNO_server_client`](https://github.com/KalashnikovKV/ZDUNO_server_client) | organizer panel                                                          |
| [`ZDUNO_server_admin`](https://github.com/KalashnikovKV/ZDUNO_server_admin)   | server and database, with the `docker-compose.yml` for the whole product |

## Features

- **In within seconds.** A six-character code or a link from a QR code, then a name. No account needed.
- **One question per screen.** The numbers at the top show which questions have an answer and lead to any of them.
- **Three kinds of questions.** One answer, several answers, a short text.
- **Nothing gets lost.** A reload, a closed tab or a lost connection does not erase the sheet.
- **A fair timer.** The server keeps the time. At zero the sheet is handed in by itself.
- **The company colour.** The whole screen is on the background the owner chose. The dark theme follows the phone.
- **The right to erase.** Participants can delete their own handed-in sheet: the name, the answers and the score disappear for the organizer too.

### When marks are shown

The organizer chooses, and the cover says so in advance.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/answer-instant.png" alt="The answer 1972 is marked red: Not correct, 0 points" width="250"></td>
    <td align="center" width="33%"><img src="docs/answer-saved.png" alt="The chosen answer is saved and there is no mark: Saved and Clear answer" width="250"></td>
    <td align="center" width="33%"><img src="docs/handed-in.png" alt="The sheet is handed in: the answers are visible, marks come after the quiz closes" width="250"></td>
  </tr>
  <tr>
    <td valign="top"><b>After every answer.</b> The server says "correct" or "not correct" at once, and the answer is final.</td>
    <td valign="top"><b>On handing in.</b> Answers save themselves and can be changed. After handing in, the score is visible, but not which answers are correct.</td>
    <td valign="top"><b>After the quiz closes.</b> The sheet is handed in, with no score yet. It appears in the same place once the organizer closes the quiz.</td>
  </tr>
</table>

How the app behaves in detail (a lost connection, a refusal from the server, another attempt, a shared phone) is described in [`docs/behaviour.md`](docs/behaviour.md).

## Getting started

The easiest way is to start the whole product from the neighbouring repository [`ZDUNO_server_admin`](https://github.com/KalashnikovKV/ZDUNO_server_admin#getting-started):

```bash
docker compose --profile full up -d --build --wait   # app → http://localhost:8080
```

For development, start the API there, and here run:

```bash
npm ci
npm run dev          # http://localhost:5173, /api is proxied to 127.0.0.1:3300
```

For another API address: `ZDUNO_API=http://127.0.0.1:4000 npm run dev`.

## Design: the filled circle

The product has one main action: pick an answer and fill in a circle. So the circle is the only motif. It is in the logo, in the options, in the quiz code and in the result. Everything else is quiet.

| What                  | What it means                                            |
| --------------------- | -------------------------------------------------------- |
| **Background colour** | the company: people see it, not the service              |
| **Dark blue**         | text, the chosen answer, the primary button              |
| **Green and red**     | only the server's decision, always with a sign and words |
| **Circle and square** | one answer and several answers                           |

There is one typeface, Rubik. Motion appears only in response to an action and is off with `prefers-reduced-motion`. Colours, classes and the list of things we do not do are in [`DESIGN.md`](DESIGN.md). The design system is shared with the panel.

## Security

- **There are no correct answers in the app.** Only the server checks. It also decides whether to show the score and the marks. Only the made-up quizzes in `demo/` have keys, and that folder is not part of the regular build.
- **The token of a sheet** lives in this browser and is sent in the `X-Attempt-Token` header. The server keeps only its hash.
- **A strict CSP:** `default-src 'self'`, no `unsafe-inline`, no external fonts or CDNs.
- **One address:** nginx proxies `/api/` to the server, so CORS is not needed.
- **An image without root** (`nginx-unprivileged`) and without source maps.

More about what is kept on the device and about running nginx behind a load balancer is in [`docs/behaviour.md`](docs/behaviour.md#what-is-kept-on-the-device).

## Development

| Command                              | What it does                                                 |
| ------------------------------------ | ------------------------------------------------------------ |
| `npm test`                           | 156 tests: scenarios on a mocked API and unit tests          |
| `npm run lint` · `npm run typecheck` | ESLint, TypeScript                                           |
| `npm run format`                     | Prettier check                                               |
| `npm run build`                      | build into `dist/`                                           |
| `npm run demo`                       | demo without a server: <http://localhost:5173/ZDUNO_client/> |
| `npm run build:demo`                 | build of the demo into `dist-demo/`                          |

<details>
<summary><b>Code structure</b></summary>

```text
src/
├── pages/        JoinPage (code) → CoverPage (name) → SheetPage (load the sheet, pick the screen)
├── components/   Sheet — the sheet, HandInPanel — handing in, ResultBlock and AnswerList — the result,
│                 QuestionRow (mark an answer), SavedQuestionRow (saves itself), Steps, Timer,
│                 StartForm and EarlierSheet — parts of the cover
├── lib/          answering.ts — two ways of taking answers behind one interface
│                 autosave.ts  — the saving queue: retries, pauses, the last choice wins
│                 handIn.ts    — handing in, also by itself at 0:00
│                 attempts.ts  — sheets of this device, earlierSheet.ts — the earlier sheet on the cover
│                 time.ts      — a timer on the server's clock
├── api/          quizApi.ts — RTK Query for /api/public/*, types.ts — formats, errors.ts — errors
├── ui/           Logo, Mark, CodeBoxes, Field, ConfirmDialog — shared with the panel
└── styles/       zduno.css — tokens and classes of the design system, sheet.css, result.css
demo/             demo for GitHub Pages: its own entry, a stand-in for the server, three quizzes
nginx/            config and security headers for the image
test/             scenarios, ways of showing marks, autosave, server refusals, deleting a sheet
```

</details>
