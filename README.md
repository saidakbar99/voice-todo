# Голосовые списки

Личное PWA: дела и список покупок, которыми можно управлять голосом.
Говорите свободно — «купить молоко, хлеб, и надо позвонить в банк», «молоко купил», «первое сделал» — приложение распознаёт речь (Groq Whisper), понимает смысл (Groq LLM `openai/gpt-oss-120b`) и само добавляет, отмечает и удаляет пункты.

Данные хранятся только на устройстве (IndexedDB через Dexie). Серверной БД нет.

## Стек

- Next.js 16 (App Router) + TypeScript + Tailwind CSS 4
- Dexie (IndexedDB), PWA: `manifest.webmanifest`, service worker `public/sw.js`
- Groq: `whisper-large-v3` (речь → текст), `openai/gpt-oss-120b` со строгой JSON-схемой (текст → действия)
- Деплой: Vercel Hobby

## Локальный запуск

```bash
npm install
cp .env.example .env.local   # и впишите ключи
npm run dev
```

Переменные окружения:

| Переменная     | Что это |
| -------------- | ------- |
| `GROQ_API_KEY` | Ключ с https://console.groq.com/keys (бесплатный тариф). Только на сервере. |
| `APP_SECRET`   | Любая длинная строка. Приложение спросит её при первом запуске. |

Микрофон в браузере работает только на `https://` или `localhost`. Чтобы проверить с телефона до деплоя, проще сразу задеплоить на Vercel.

Service worker регистрируется только в production-сборке (`npm run build && npm start`).

## Деплой на Vercel

1. https://vercel.com/new → Import этого репозитория (Framework: Next.js, настройки по умолчанию).
2. Settings → Environment Variables: добавить `GROQ_API_KEY` и `APP_SECRET`.
3. Deploy. Открыть адрес на Android в Chrome → меню ⋮ → «Добавить на главный экран».

## Как устроено

- `POST /api/voice` — multipart: `audio`, `duration`, `items` (JSON), `activeTab`. Whisper → LLM → `{ transcript, actions, message? }`.
- `POST /api/text` — JSON `{ text, items, activeTab }`, тот же разбор без Whisper.
- `POST /api/auth` — проверка секрета.
- Все `/api/*` требуют заголовок `x-app-secret`, иначе 401.
- Лимиты: аудио ≤ 60 с и ≤ 5 МБ, текст ≤ 1000 символов. 429 от Groq → «Лимит, попробуйте через минуту».
- Сервер заменяет uuid пунктов на короткие id (`t1`, `s2` — номер по порядку на экране), чтобы модель надёжнее сопоставляла «первое сделал», а затем проверяет и переводит ответ обратно: неизвестные id отбрасываются, дубли незавершённых пунктов не создаются.
- Клиент применяет пакет действий одной транзакцией IndexedDB; «Отменить» в тосте откатывает весь пакет.
- Без сети текст из поля ввода добавляется в активный список как есть.

Файлы: серверная логика — `src/lib/server/`, клиентская БД и применение действий — `src/lib/db.ts`, интерфейс — `src/components/`.

Иконки генерируются скриптом без зависимостей: `node scripts/gen-icons.mjs`.
