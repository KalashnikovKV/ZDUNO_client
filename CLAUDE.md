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
```

Перед тем как сказать «готово», прогоняй `npm run lint && npm run typecheck && npm test && npm run format`. Для изменений, которые видно на экране, ещё скилл `zduno-ui-review`.

API должен быть запущен отдельно (`npm run dev` в `../ZDUNO_server_admin`). Весь продукт целиком описан в скиле `zduno-stack` того репозитория.

## Устройство

- `src/routes.tsx` — три экрана:
  - `/` — ввод кода (`JoinPage`);
  - `/q/:code` — обложка квиза и имя (`CoverPage`); если на устройстве есть прошлый лист, обложка предлагает продолжить открытый или показывает балл сданного;
  - `/a/:attemptId` — лист ответов и результат (`SheetPage`).
- `src/api/quizApi.ts` — RTK Query к `/api/public/*`. Токен попытки идёт в заголовке `X-Attempt-Token`.
- `src/lib/attempts.ts` — попытки этого браузера в `localStorage` (`zduno.attempts`), чтобы перезагрузка страницы не теряла лист. Если хранилище отказало (приватный режим, квота), попытка живёт в памяти вкладки. Запись живёт сутки (`savedAt`), сданная — два часа (`finishedAt`); на код хранится один открытый лист. Запись без `savedAt` получает метку «сейчас».
- `src/lib/theme.ts` — `useTheme`: краска компании (`quiz.theme`) в `data-theme` на `<html>` для обложки и листа; `form`, пустое или незнакомое значение — атрибута нет.
- `src/lib/time.ts` — таймер с поправкой на разницу часов клиента и сервера. Поправку меряют в момент ответа (`receivedAt` ставит `quizApi`), а не при показе: иначе ответ из кэша прибавлял бы время.
- `src/components/` — `QuestionRow` (вопрос с кружками; сообщает листу о выбранном, но не отмеченном ответе через `onDraft`), `Timer` (циферблат), `ResultBlock` (оценка красной ручкой).
- `src/ui/`, `src/styles/zduno.css` — общая с панелью дизайн-система, см. `DESIGN.md`.
- `nginx/`, `Dockerfile` — production-сборка: статика плюс прокси `/api/` на контейнер `api`, строгий CSP.

## Правила

- **Клиент ничего не проверяет сам.** Правильных ответов здесь нет и быть не должно. Баллы, «верно/неверно», «сдал / не сдал», дедлайн и «ответ уже дан» приходят от сервера. Не добавляй их вычисление на клиенте даже «для скорости».
- **Только один origin.** Запросы идут на относительный `/api/`, без абсолютных адресов API и без `credentials: 'include'`. CSP в `nginx/security-headers.conf` (`connect-src 'self'`) иначе их заблокирует.
- **CSP без `unsafe-inline`.** Не добавляй `<script>`/`<style>` в `index.html`, inline-обработчики и сторонние CDN. Шрифты — из `@fontsource*`, они собираются в `dist/assets`.
- **Общие файлы одинаковые в двух фронтендах:**
  - `src/styles/zduno.css`;
  - `src/ui/Logo.tsx`, `PenMark.tsx`, `CodeBoxes.tsx`, `Field.tsx`;
  - `src/lib/code.ts`;
  - `DESIGN.md`, `docs/contrast.mjs`, `nginx/security-headers.conf`, `eslint.config.js`;
  - `.claude/skills/zduno-ui-review/`.

  Поменял здесь — перенеси в `../ZDUNO_server_client` и проверь `diff`.

- **Дизайн — по `DESIGN.md`.** Три «чернила»: бланковая зелёная краска, графит, красная ручка. Красный — только для проверки. Регистр предложением, без прописных подписей и «→». Новый цвет, тень или шрифт — сначала в `DESIGN.md` и `zduno.css`, потом в разметку. Скилл `frontend-design` — для новых экранов, но решения из `DESIGN.md` важнее.
- **Доступность.** Варианты — настоящие `radio`/`checkbox` с подписью. Индикаторы с `aria-label` или `aria-hidden`. Фокус виден. `prefers-reduced-motion` уважаем.
- **Тексты интерфейса — по-английски**, предложением, глаголом: «Mark answer», «Hand in the sheet».
- Пушить, деплоить и коммитить — только по явной просьбе владельца. Зависимости — с точной версией (`npm install -E`), затем `npm audit`.
