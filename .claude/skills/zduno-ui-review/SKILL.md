---
name: zduno-ui-review
description: Check a visible change in a ZDUNO front-end (participant app or organizer panel) in a real browser against the answer-sheet design system in DESIGN.md — screenshots at phone and desktop width, design rules, accessibility, the CSP, and that shared files are still identical in both front-ends. Use after changing anything under src/pages, src/components, src/ui or src/styles, and before calling UI work finished.
---

# ZDUNO UI review

ZDUNO has two front-ends with one design system: `ZDUNO_client` (participant) and `ZDUNO_server_client` (organizer panel). Read `DESIGN.md` first; it is the source of truth.

## 1. Run it

- Start the API, then `npm run dev` here. See the `zduno-stack` skill in `../ZDUNO_server_admin` for the whole stack and demo data.
- Participant app: http://localhost:5173. Panel: http://localhost:5174.
- To check the production build with nginx and the real CSP, use the Docker mode of `zduno-stack` (ports 8080 and 8090).

## 2. Look at it

Take screenshots of every state the change touches, at **390×844** and **1280×860**:

- empty;
- loading;
- error;
- filled;
- the longest realistic text.

Use the Playwright MCP tools when available. Otherwise use the CLI with the system Chrome:

```bash
npx -y playwright@1 screenshot --channel chrome --viewport-size "390,844" --full-page <url> <scratch>/name.png
```

Open the images and judge them. A green test run doesn't show what the screen looks like.

## 3. Design rules (from DESIGN.md)

- [ ] **Three inks, each with one job:**
  - form green (`--color-form*`) for what the system printed;
  - graphite for what a person did and for main text and primary buttons;
  - red pen (`--color-pen`) only for grading: ticks, crosses, the score, the last 30 seconds of the timer.

  Red is never used for decoration or for ordinary links.
- [ ] Shapes mean something:
  - a circle is one answer;
  - a rounded square (`data-shape='square'`) is several answers;
  - `.char-box` is for code characters;
  - `.timing-mark` shows open (tint) or answered (graphite).

  Don't use them as decoration.
- [ ] Type:
  - IBM Plex Sans; condensed (`condensed` utility) for headings, labels and digits;
  - normal width for body text;
  - Nanum Pen Script (`.pen`) only for red-pen marks.

  Use sentence case everywhere. No ALL-CAPS labels, no monospace "technical" labels, no "→" in buttons.
- [ ] Components come from `src/styles/zduno.css` (`.sheet`, `.label`, `.table-head`, `.input`, `.btn-*`, `.bubble`, `.notice`, `.band-rows`). Don't add one-off colours, grey shadows or rounded cards.
- [ ] Motion only in answer to an action, and nothing moves under `prefers-reduced-motion`.
- [ ] On a phone nothing scrolls sideways. Grid wrappers around tables use `grid-cols-[minmax(0,1fr)]`.
- [ ] UI copy is in English and says what happens ("Publish and get the code"). Errors say what to do next. Empty screens offer an action.

## 4. Accessibility

- [ ] Choices are real `radio`/`checkbox` inputs with labels; tests find them with `getByRole(…, { name })`.
- [ ] Every interactive element is reachable by Tab, the focus ring is visible, and dialogs trap and return focus (native `<dialog>`).
- [ ] Decorative SVG has `aria-hidden`. Meaningful marks (correct, wrong, score) have an accessible name.
- [ ] Every page has one `h1` (a hidden one where the visible title is an input or a form row), and heading levels go down one step at a time.
- [ ] A link or button with `aria-label` contains its visible text in that label. Simpler: let the name come from the content and add the rest as `sr-only` text (the logo links do this).
- [ ] `aria-label` sits only on elements with a role: on a `<p>` or `<div>` of code boxes add `role="img"`.
- [ ] Two dialogs on one page don't share ids (`ConfirmDialog` uses `useId`).
- [ ] If `axe-core` is at hand (it is not a dependency here), inject it with Playwright in a context with `bypassCSP: true` on the dev servers and expect zero violations on the screens you touched.
- [ ] Text contrast is at least 4.5:1. Graphite and `--color-form-strong` pass everywhere. `--color-form` passes on the sheet (4.9:1) and on `.band-rows` stripes (4.5:1) but fails on the full tint `--color-form-tint` (4.3:1), so text on the tint is graphite or `--color-form-strong`.

## 5. Security and build

- [ ] No inline `<script>`/`<style>`, external fonts, CDNs or absolute API URLs. The CSP in `nginx/security-headers.conf` would block them in production.
- [ ] The browser console is clean. The only expected error is a `401` from `/api/auth/me` before sign-in in the panel.

## 6. Shared files

These must be byte-identical in both front-ends:

- `src/styles/zduno.css`;
- `src/ui/{Logo,PenMark,CodeBoxes,Field}.tsx`;
- `src/lib/code.ts`;
- `DESIGN.md`;
- `nginx/security-headers.conf`;
- `eslint.config.js`;
- this skill.

```bash
for f in src/styles/zduno.css src/ui/Logo.tsx src/ui/PenMark.tsx src/ui/CodeBoxes.tsx src/ui/Field.tsx \
         src/lib/code.ts DESIGN.md nginx/security-headers.conf eslint.config.js .claude/skills/zduno-ui-review/SKILL.md; do
  diff -q "../ZDUNO_client/$f" "../ZDUNO_server_client/$f" || echo "differs: $f"
done
```

## 7. Finish

Run `npm run lint && npm run typecheck && npm test && npm run format` in every front-end you touched.
