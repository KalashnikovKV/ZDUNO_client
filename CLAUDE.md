# ZDUNO — приложение участника (`ZDUNO_client`)

Здесь сотрудник открывает квиз по шестизначному коду или ссылке `/q/:code`, вводит имя, отвечает на вопросы и видит результат. Аккаунта у участника нет. Соседние репозитории:

- `../ZDUNO_server_admin` — API (Fastify + PostgreSQL), там же `docker-compose.yml` для всего продукта;
- `../ZDUNO_server_client` — панель организатора.

## Команды

```bash
npm run dev        # http://localhost:5173, /api проксируется на 127.0.0.1:3300 (или ZDUNO_API=…)
npm test           # vitest + Testing Library, API замокан в test/api-mock.ts
npm run lint && npm run typecheck && npm run format
npm run build      # tsc -b && vite build → dist/
npm run demo       # демо без сервера: http://localhost:5173/ZDUNO_client/
npm run build:demo # демо для GitHub Pages → dist-demo/
```

Перед тем как сказать «готово», прогоняй `npm run lint && npm run typecheck && npm test && npm run format`. Для изменений, которые видно на экране, ещё скилл `zduno-ui-review`.

API должен быть запущен отдельно (`npm run dev` в `../ZDUNO_server_admin`). Весь продукт целиком описан в скиле `zduno-stack` того репозитория.

## Устройство

- `src/routes.tsx` — три экрана:
  - `/` — ввод кода (`JoinPage`);
  - `/q/:code` — обложка квиза и имя (`CoverPage`: загрузка и карточка квиза; `components/StartForm.tsx` — имя, ID и старт; `components/EarlierSheet.tsx` и `lib/earlierSheet.ts` — прошлый лист), строка «Marks» о том, когда видны оценки (`quiz.feedback`), и второе обязательное поле, если у квиза есть `participantIdLabel` (отправляется `{ name, participantId }`, без подписи — только `{ name }`; отказ сервера по `details` с path `participantId` — под полем); если на устройстве есть прошлый лист, обложка предлагает продолжить открытый или показывает балл сданного («Handed in, marks after the quiz closes», пока сервер прячет оценки; обложка перечитывает лист при каждом открытии);
  - `/a/:attemptId` — лист ответов и результат (`SheetPage`).
- `src/api/` — `types.ts` (что присылает API), `errors.ts` (ошибка словами и кодом, `saveOutcome()`), `quizApi.ts` — RTK Query к `/api/public/*`. Принятый ответ попадает в лист из кэша через одну функцию `putAnswer()`. Токен попытки идёт в заголовке `X-Attempt-Token`. Лист приходит с `feedback` (`instant` / `on_hand_in` / `after_close`) и `marks` (`shown` / `score_only` / `hidden`); `received()` подставляет `instant` и `shown` для старого сервера без этих полей, а незнакомое значение читает как «сохранять по ходу, оценок не показывать» (`feedbackOf`, `marksOf`). `score`, `passed` и `answer.correct` могут быть `null`. `answer` — режим instant (ответ окончательный, `{ correct, score }`); `saveAnswer` (`POST …/answers` → `{ saved: true }`) и `clearAnswer` (`DELETE …/answers/:questionId`) — режимы, где ответы сохраняются сами; `saveOutcome()` (`errors.ts`) переводит их ошибки в исход для очереди.
- `src/lib/attempts.ts` — попытки этого браузера в `localStorage` (`zduno.attempts`), чтобы перезагрузка страницы не теряла лист. Если хранилище отказало (приватный режим, квота), попытка живёт в памяти вкладки. Открытая запись живёт сутки (`savedAt`), сданная — два часа от `finishedAt`; пока сервер прячет оценки сданного листа (`marks: 'hidden'`, `markFinished(id, true)` → `awaitingMarks`), — семь дней, а когда оценки показаны, два часа отсчитываются заново. На код хранится один открытый лист. Запись без `savedAt` получает метку «сейчас». Запись следует за сервером через `useAttemptRecord()` (`lib/earlierSheet.ts`): листа больше нет — забыть, сдан — `markFinished()`; им пользуются обложка и `SheetPage`.
- `src/lib/autosave.ts` — `AnswerSaver`, очередь автосохранения для режимов `on_hand_in` и `after_close`: один запрос на весь лист, последний выбор побеждает, совпадающий с сервером не шлётся, текст — после паузы 700 мс или ухода из поля; 429 — пауза 15 с и продолжение само, обрыв сети или 5xx — «Not saved» и Try again, 400 — ждёт правки, 409/410/404 — сохранение останавливается, лист перечитывается. `saveAll()` для сдачи и автосдачи на 0:00, `leave()` при уходе со страницы, `stop()` после сдачи. Ничего не знает о правильности ответов.
- `src/lib/theme.ts` — `useTheme`: цвет компании (`quiz.theme`) в `data-theme` на `<html>` для обложки и листа; `form`, пустое или незнакомое значение — атрибута нет.
- `src/lib/time.ts` — таймер с поправкой на разницу часов клиента и сервера. Поправку меряют в момент ответа (`receivedAt` ставит `quizApi`), а не при показе: иначе ответ из кэша прибавлял бы время.
- `src/components/` — `QuestionParts` (общая разметка вопроса: заголовок, баллы, кружки, строка ответа, решение сервера; отметки — только при `marks: 'shown'`, через `markOf` из `lib/sheet.ts`), `QuestionRow` (режим instant: Mark answer; сообщает листу о выбранном, но не отмеченном ответе через `onDraft`; отказ сервера в текстовом ответе (400) пишет под полем), `SavedQuestionRow` (режимы с автосохранением: без Mark answer, статус Saving… / Saved / Cleared / Not saved + Try again, «Clear answer»), `Timer`, `Steps` (номера вопросов: где ответ уже есть, переход к любому), `AnswerList` (в итоге — свои ответы и отметки, без ключа), `ResultBlock` (по `marks`: `shown` — балл и отметки, `score_only` — балл и «Passed / Not passed» без отметок, `hidden` — «Your sheet is handed in…» без балла), `DeleteSheet` (участник стирает свой сданный лист: `DELETE /api/public/attempts/:id`, после 204 или 404 запись уходит из `localStorage`). `ConfirmDialog` лежит в `src/ui/` и общий с панелью.
- Лист разложен по обязанностям, `SheetPage` только загружает попытку и выбирает экран (лист, «листа больше нет», ошибка):
  - `components/Sheet.tsx` — сам лист: **один вопрос за раз**, остальные смонтированы с `hidden`, поэтому черновики и очередь сохранения не теряются; `components/HandInPanel.tsx` — низ листа: сдать, спросить о пустых вопросах, сказать, что помешало;
  - `lib/answering.ts` — `useAnswering()`: два способа принимать ответы за одним интерфейсом `Answering` (`useInstantAnswers` — Mark answer, `useSavedAnswers` — `AnswerSaver`). Всё, чем режимы различаются (слова, что считать отвеченным, что дослать при сдаче и на 0:00), — здесь, а не условиями в разметке;
  - `lib/handIn.ts` — `useHandIn()`: сдача по кнопке и автосдача на 0:00 с повтором; `lib/questionFocus.ts` — `useQuestionFocus()`: какой вопрос открыт и куда уходит фокус (`goTo()`).
- В режимах с автосохранением черновики `onDraft` не нужны: их заменяет `AnswerSaver`, сдача сначала вызывает `saveAll()`, автосдача на 0:00 тоже досылает несохранённое и сдаёт в любом случае; предупреждение при закрытии страницы — пока есть несохранённое.
- В режиме instant сдача листа отмечает выбранные, но не отмеченные ответы **по одному** (`markDrafts` в `lib/answering.ts`): бюджет листа на сервере — 120 запросов в минуту. Отказ (400) не останавливает остальные, но блокирует сдачу и называет вопрос; 429, обрыв сети или ошибка сервера останавливают отправку, выбранное остаётся, сдачу можно повторить. После 400 и 429 лист не перечитывается (`invalidatesTags` в `quizApi`).
- «Start again» и «You can take the quiz again» — только через `canStartAgain()` из `lib/sheet.ts` (там же `savesAsYouGo()` и `toggleOption()`): сервер присылает `quiz.closed`, закрытый квиз заново не начать. Старый сервер без этого поля — как раньше, предлагаем.
- Тексты ошибок — слова сервера (`errorMessage`), в том числе для 429 (какой лимит и сколько ждать) и `409 quiz_full` (у квиза уже 5000 листов). Ошибку конкретного поля (`details` у 400 `validation_error`) достаёт `fieldError`. Тексты API для тестов собраны в `test/api-mock.ts` (`API`).
- `src/ui/`, `src/styles/zduno.css` — общая с панелью дизайн-система, см. `DESIGN.md`.
- `demo/` — демо для GitHub Pages (https://kalashnikovkv.github.io/ZDUNO_client/): `vite --mode demo` берёт вход `demo/main.tsx` вместо `src/main.tsx`. Экраны и запросы те же, но `window.fetch` отвечает `demo/server.ts` — замена `/api/public/*` в самой странице, листы в `sessionStorage`. `demo/quizzes.ts` — три выдуманных квиза, по одному на режим оценок. Поменялся формат или слова API — поправь и `demo/server.ts`. Выкладывает job `pages` в CI: только из `main`, после тестов и образа. Pages не шлёт наших заголовков и не знает маршрутов, поэтому CSP лежит в `<meta>`, а `404.html` — копия `index.html` (плагин `demoSite` в `vite.config.ts`).
- `nginx/`, `Dockerfile` — production-сборка: статика плюс прокси `/api/` на контейнер `api`, строгий CSP. Базовые образы (`node`, `nginx-unprivileged`, синтаксис Dockerfile) закреплены по digest мультиархитектурного индекса; как обновить — в комментарии в начале `Dockerfile`, менять вместе с другим фронтендом и API.

## Правила

- **`src/` не импортирует `demo/`.** Там лежат ответы демо-квизов, и сборка публичная. Вопросы настоящих квизов и встроенных шаблонов API туда не копируй. Первое проверяет `test/demo.test.ts`.
- **Клиент ничего не проверяет сам.** Правильных ответов здесь нет и быть не должно: участнику их не показываем и после сдачи (решение владельца от 2026-12-25). Баллы, «верно/неверно», «сдал / не сдал», дедлайн, «ответ уже дан» и что из оценок показать (`marks`) приходят от сервера. Не добавляй их вычисление на клиенте даже «для скорости».
- **Только один origin.** Запросы идут на относительный `/api/`, без абсолютных адресов API и без `credentials: 'include'`. CSP в `nginx/security-headers.conf` (`connect-src 'self'`) иначе их заблокирует.
- **CSP без `unsafe-inline`.** Не добавляй `<script>`/`<style>` в `index.html`, inline-обработчики и сторонние CDN. Шрифты — из `@fontsource*`, они собираются в `dist/assets`.
- **Общие файлы одинаковые в двух фронтендах:**
  - `src/styles/zduno.css`;
  - `src/ui/Logo.tsx`, `Mark.tsx`, `CodeBoxes.tsx`, `Field.tsx`, `ConfirmDialog.tsx`;
  - `src/lib/code.ts`, `src/lib/title.ts`, `src/components/FocusOnNavigate.tsx`;
  - `DESIGN.md`, `docs/contrast.mjs`, `nginx/security-headers.conf`, `eslint.config.js`;
  - `.claude/skills/zduno-ui-review/`.

  Поменял здесь — перенеси в `../ZDUNO_server_client` и проверь `diff`.

- **Дизайн — по `DESIGN.md`.** Один мотив — закрашенный кружок; цвет компании — фон, а не цвет текста; зелёный и красный — только решение сервера и ошибки. Регистр предложением, без прописных подписей и «→». Новый цвет, тень или шрифт — сначала в `DESIGN.md` и `zduno.css`, потом в разметку. Скилл `frontend-design` — для новых экранов, но решения из `DESIGN.md` важнее.
- **Доступность.** Варианты — настоящие `radio`/`checkbox` с подписью. Индикаторы с `aria-label` или `aria-hidden`. Фокус виден. `prefers-reduced-motion` уважаем.
- **Тексты интерфейса — по-английски**, предложением, глаголом: «Mark answer», «Hand in the sheet».
- Пушить, деплоить и коммитить — только по явной просьбе владельца. Зависимости — с точной версией (`npm install -E`), затем `npm audit`.
