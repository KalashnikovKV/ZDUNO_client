<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
  <img src="docs/logo.png" alt="ZDUNO" width="220">
</picture>

### Приложение участника

Ввести код, ответить на вопросы, увидеть результат.<br>
С телефона и без регистрации.

**[Открыть демо](https://kalashnikovkv.github.io/ZDUNO_client/)** · три квиза на выдуманных данных, без сервера

[![CI](https://github.com/KalashnikovKV/ZDUNO_client/actions/workflows/ci.yml/badge.svg)](https://github.com/KalashnikovKV/ZDUNO_client/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-1F2742?logo=react&logoColor=white)
![RTK Query](https://img.shields.io/badge/RTK_Query-2.17-1F2742?logo=redux&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-1F2742?logo=vite&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-1F2742?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/tests-156_passing-0B7A53)
![npm audit](https://img.shields.io/badge/npm_audit-0_vulnerabilities-0B7A53)

[Возможности](#возможности) · [Запуск](#запуск) · [Дизайн](#дизайн-закрашенный-кружок) · [Безопасность](#безопасность) · [Разработка](#разработка)

</div>

<p align="center">
  <img src="docs/hero.png" alt="Пять экранов: код квиза, обложка, вопрос, ответ с отметкой сервера и итог; фон — цвет компании" width="900">
</p>

ZDUNO — квизы и проверочные тесты для компаний: вводный тест новичка, техника безопасности, пятничная викторина. Организатор показывает код на экране, участники открывают квиз здесь.

| Репозиторий                                                                   | Роль                                                          |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **`ZDUNO_client`**, вы здесь                                                  | приложение участника                                          |
| [`ZDUNO_server_client`](https://github.com/KalashnikovKV/ZDUNO_server_client) | панель организатора                                           |
| [`ZDUNO_server_admin`](https://github.com/KalashnikovKV/ZDUNO_server_admin)   | сервер и база, там же `docker-compose.yml` для всего продукта |

## Возможности

- **Вход за секунды.** Код из шести знаков или ссылка из QR, потом имя. Аккаунт не нужен.
- **Один вопрос на экране.** Номера сверху показывают, где ответ уже есть, и ведут к любому вопросу.
- **Три типа вопросов.** Один ответ, несколько ответов, короткий текст.
- **Ничего не теряется.** Перезагрузка, закрытая вкладка или пропавшая сеть не стирают лист.
- **Честный таймер.** Время считает сервер. На нуле лист сдаётся сам.
- **Цвет компании.** Весь экран — на фоне, который выбрал владелец. Тёмная тема следует за телефоном.
- **Право стереть.** Свой сданный лист участник может удалить: имя, ответы и балл исчезнут и у организатора.

### Когда видны оценки

Режим выбирает организатор, обложка говорит о нём заранее.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/answer-instant.png" alt="Ответ «1972» отмечен красным: Not correct, 0 points" width="250"></td>
    <td align="center" width="33%"><img src="docs/answer-saved.png" alt="Выбранный ответ сохранён, оценки нет: Saved и Clear answer" width="250"></td>
    <td align="center" width="33%"><img src="docs/handed-in.png" alt="Лист сдан: ответы видны, оценки появятся после закрытия квиза" width="250"></td>
  </tr>
  <tr>
    <td valign="top"><b>После каждого ответа.</b> Сервер сразу говорит «верно» или «неверно», ответ окончательный.</td>
    <td valign="top"><b>При сдаче.</b> Ответы сохраняются сами, их можно менять. После сдачи виден балл, но не то, какие ответы верны.</td>
    <td valign="top"><b>После закрытия квиза.</b> Лист сдан, балла пока нет. Он появится здесь же, когда организатор закроет квиз.</td>
  </tr>
</table>

Как приложение ведёт себя в деталях — при обрыве сети, отказе сервера, повторе, на общем телефоне — описано в [`docs/behaviour.md`](docs/behaviour.md).

## Запуск

Проще всего поднять весь продукт из соседнего репозитория [`ZDUNO_server_admin`](https://github.com/KalashnikovKV/ZDUNO_server_admin#запуск):

```bash
docker compose --profile full up -d --build --wait   # приложение → http://localhost:8080
```

Для разработки запустите там API, а здесь:

```bash
npm ci
npm run dev          # http://localhost:5173, /api проксируется на 127.0.0.1:3300
```

Другой адрес API: `ZDUNO_API=http://127.0.0.1:4000 npm run dev`.

## Дизайн: закрашенный кружок

Главное действие в продукте одно: выбрать ответ и закрасить кружок. Поэтому кружок — единственный мотив. Он в логотипе, в вариантах, в коде квиза и в итоге. Остальное тихое.

| Что                   | Что значит                                         |
| --------------------- | -------------------------------------------------- |
| **Цвет фона**         | компания: человек видит её, а не сервис            |
| **Тёмно-синий**       | текст, выбранный ответ, главная кнопка             |
| **Зелёный и красный** | только решение сервера, всегда со знаком и словами |
| **Круг и квадрат**    | один ответ и несколько ответов                     |

Шрифт один — Rubik. Движение появляется только в ответ на действие и отключается при `prefers-reduced-motion`. Цвета, классы и список того, чего не делаем, — в [`DESIGN.md`](DESIGN.md). Дизайн-система общая с панелью.

## Безопасность

- **Правильных ответов в приложении нет.** Проверяет только сервер. Он же решает, показать ли балл и отметки. Ключи есть лишь у выдуманных квизов из `demo/`, в обычную сборку эта папка не входит.
- **Токен листа** живёт в этом браузере и уходит в заголовке `X-Attempt-Token`. На сервере хранится только его хеш.
- **Строгий CSP:** `default-src 'self'`, без `unsafe-inline`, внешних шрифтов и CDN.
- **Один адрес:** nginx проксирует `/api/` на сервер, CORS не нужен.
- **Образ без root** (`nginx-unprivileged`), без source maps.

Подробнее о хранении на устройстве и о настройке nginx за балансировщиком — в [`docs/behaviour.md`](docs/behaviour.md#что-хранится-на-устройстве).

## Разработка

| Команда                              | Что делает                                              |
| ------------------------------------ | ------------------------------------------------------- |
| `npm test`                           | 156 тестов: сценарии на замоканном API и юнит-тесты     |
| `npm run lint` · `npm run typecheck` | ESLint, TypeScript                                      |
| `npm run format`                     | проверка Prettier                                       |
| `npm run build`                      | сборка в `dist/`                                        |
| `npm run demo`                       | демо без сервера: <http://localhost:5173/ZDUNO_client/> |
| `npm run build:demo`                 | сборка демо в `dist-demo/`                              |

<details>
<summary><b>Структура кода</b></summary>

```text
src/
├── pages/        JoinPage (код) → CoverPage (имя) → SheetPage (загрузить лист и выбрать экран)
├── components/   Sheet — лист, HandInPanel — сдача, ResultBlock и AnswerList — итог,
│                 QuestionRow (отметить ответ), SavedQuestionRow (сохраняется сам), Steps, Timer,
│                 StartForm и EarlierSheet — части обложки
├── lib/          answering.ts — два способа принимать ответы за одним интерфейсом
│                 autosave.ts  — очередь сохранения: повторы, паузы, последний выбор
│                 handIn.ts    — сдача и автосдача на 0:00
│                 attempts.ts  — листы этого устройства, earlierSheet.ts — прошлый лист на обложке
│                 time.ts      — таймер по часам сервера
├── api/          quizApi.ts — RTK Query к /api/public/*, types.ts — форматы, errors.ts — ошибки
├── ui/           Logo, Mark, CodeBoxes, Field, ConfirmDialog — общие с панелью
└── styles/       zduno.css — токены и классы дизайн-системы, sheet.css, result.css
demo/             демо для GitHub Pages: свой вход, замена сервера в странице, три квиза
nginx/            конфиг и заголовки безопасности для образа
test/             сценарии, режимы оценок, автосохранение, отказы сервера, удаление листа
```

</details>

**Claude Code:** правила проекта в `CLAUDE.md`, скиллы `zduno-ui-review` (проверка экрана в браузере) и `frontend-design` (официальный скилл Anthropic из [anthropics/skills](https://github.com/anthropics/skills), Apache 2.0) — в `.claude/skills/`. Файлы дизайн-системы одинаковы здесь и в панели, их список — в `CLAUDE.md`.
