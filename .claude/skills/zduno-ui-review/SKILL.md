---
name: zduno-ui-review
description: Check a visible change in a ZDUNO front-end (participant app or organizer panel) in a real browser against the design system in DESIGN.md — screenshots at phone and desktop width, design rules, accessibility, the CSP, and that shared files are still identical in both front-ends. Use after changing anything under src/pages, src/components, src/ui or src/styles, and before calling UI work finished.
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

- [ ] **The filled bubble is the one motif.** It means "chosen", and in the editor "the correct answer". Dashed means nothing there yet, a cross means a wrong answer. Don't use it as decoration.
- [ ] A circle is one answer; a rounded square (`data-shape='square'`) is several answers.
- [ ] **The company colour is a ground, never a text colour.** `.stage` is a whole screen (participant, projector, sign-in), `.ground` a part of one. Check the screen in at least two company colours (`data-theme`).
- [ ] Green and red (`correct`, `wrong`) only for the server's marks and for errors, always with a sign or words beside them.
- [ ] A participant never sees the correct answer, only their own answer and the server's mark.
- [ ] Type: Rubik only, sizes from the `--text-*` tokens. Sentence case. No ALL-CAPS labels, no monospace labels, no "·" chains, no "→" in buttons.
- [ ] Components come from `src/styles/zduno.css` (`.label`, `.input`, `.btn-*`, `.bubble`, `.code`, `.notice`, `.card`) and, in the panel, `panel.css`. Don't add one-off colours, shadows or identical card grids.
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
- [ ] `node docs/contrast.mjs` says "all pass" after any change of a colour token.

## 5. Security and build

- [ ] No inline `<script>`/`<style>`, external fonts, CDNs or absolute API URLs. The CSP in `nginx/security-headers.conf` would block them in production.
- [ ] The browser console is clean. The only expected error is a `401` from `/api/auth/me` before sign-in in the panel.

## 6. Shared files

These must be byte-identical in both front-ends:

- `src/styles/zduno.css`;
- `src/ui/{Logo,Mark,CodeBoxes,Field,ConfirmDialog}.tsx`;
- `src/lib/{code,title}.ts`, `src/components/FocusOnNavigate.tsx`;
- `DESIGN.md`, `docs/contrast.mjs`;
- `nginx/security-headers.conf`;
- `eslint.config.js`;
- this skill.

```bash
for f in src/styles/zduno.css src/ui/Logo.tsx src/ui/Mark.tsx src/ui/CodeBoxes.tsx src/ui/Field.tsx \
         src/ui/ConfirmDialog.tsx src/lib/code.ts src/lib/title.ts src/components/FocusOnNavigate.tsx \
         DESIGN.md docs/contrast.mjs nginx/security-headers.conf eslint.config.js .claude/skills/zduno-ui-review/SKILL.md; do
  diff -q "../ZDUNO_client/$f" "../ZDUNO_server_client/$f" || echo "differs: $f"
done
```

## 7. Finish

Run `npm run lint && npm run typecheck && npm test && npm run format` in every front-end you touched.
