# Voice To-Do

**A to-do and shopping list you manage by just talking.**

[Русская версия](README.ru.md)

Open the **Shopping** tab, press the mic and say whatever comes to mind: *"milk, two loaves of bread, and some eggs"*. The app transcribes your speech, works out what you meant, and adds **Milk**, **Bread** (*2 loaves*) and **Eggs** as separate items. Later you say *"got the milk"* or *"the first one is done"* and the right items get checked off.

**▶ Live demo:** https://voice-todo-dbls.vercel.app/?demo. No sign-up; your lists stay in your browser.

<p align="center">
  <img src="docs/shopping.png" width="260" alt="Shopping list with items and a microphone button" />
  &nbsp;
  <img src="docs/todo.png" width="260" alt="To-do list" />
  &nbsp;
  <img src="docs/signin.png" width="260" alt="Sign-in screen with a Try the demo button" />
</p>

## Features

- **Free-form voice commands.** Several things in one sentence get split into separate items, and filler words are dropped.
- **New items go to the tab you're on.** On To-do, "buy milk" becomes the task *Buy milk*; on Shopping, it becomes *Milk*. Existing items in either list can still be checked off or removed by voice.
- **Merge, split and rename items by voice:** "merge the first two", "split it into two", "rename the bread to rye bread".
- **Understands references to existing items:** "got the milk", "bread's done", "the second one is done", "remove the eggs", "clear bought items". Grammatical cases and synonyms are matched loosely.
- **Quantities and details go into a note:** "milk, 2 liters" becomes **Milk** with the note *2 liters*.
- **No duplicates, no guessing.** If the app isn't sure what you meant, it says so instead of making up a change.
- **Undo** for the whole batch of changes from one command.
- **Manual control as a fallback:** tap to check an item, swipe left to delete, or type a command instead of speaking.
- **Installable PWA** (Android, Chrome) with offline viewing. Data lives on the device in IndexedDB.
- **Russian and English** interface, picked from the browser's main language (Russian → Russian, anything else → English). It's built for Russian speech with occasional Uzbek words, and English works too.
- **Runs entirely on free tiers:** Vercel Hobby and the Groq free API.

## How it works

```
 Mic (MediaRecorder, webm/opus)
        │  audio + current items + active tab
        ▼
 POST /api/voice ──► Groq Whisper (whisper-large-v3) ──► transcript
        │
        ▼
 Groq LLM (openai/gpt-oss-120b, strict JSON schema) ──► actions
        │  [{ type: "add", list: "shopping", text: "Milk", note: "2 liters" },
        │   { type: "complete", id: "…" }, …]
        ▼
 Client applies actions to IndexedDB in one transaction → toast with Undo
```

- The server swaps item UUIDs for short positional ids (`t1`, `s2`, …), so the model can resolve phrases like "the first one". It then validates the reply: unknown ids are dropped and open duplicates are skipped.
- Typed commands go through `POST /api/text`, which runs the same parsing without Whisper.
- The Groq API key stays on the server. Every `/api/*` call needs the app secret, or comes from the rate-limited demo mode.

## Tech stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Dexie (IndexedDB) · Groq API (Whisper + gpt-oss-120b) · Vercel

## Run it yourself

```bash
git clone https://github.com/saidakbar99/voice-todo.git
cd voice-todo
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

| Variable            | Required | Description |
| ------------------- | -------- | ----------- |
| `GROQ_API_KEY`      | yes      | Free key from https://console.groq.com/keys |
| `APP_SECRET`        | yes      | Any long random string. You enter it once on your device to unlock your own lists. |
| `DEMO_ENABLED`      | no       | `true` shows a **Try the demo** button and enables `/?demo`. |
| `GROQ_DEMO_API_KEY` | no       | Separate key, ideally from another Groq account, so demo visitors don't use up your own quota. |

### Deploy to Vercel

1. Import the repository at https://vercel.com/new. The default Next.js settings work.
2. Add the environment variables above before you click **Deploy**.
3. On Android, open the site in Chrome, then ⋮ → **Add to Home screen**.

### Demo mode limits

Demo visitors get the same limits as the owner (recordings up to 60 s, typed commands up to 1000 characters), plus about 12 requests per 10 minutes per IP. Their lists are stored in a separate IndexedDB database in their own browser.

## Project structure

```
src/app/api/{voice,text,auth}/route.ts   API routes
src/lib/server/                          Groq calls, LLM prompt and schema, auth, rate limit
src/lib/db.ts                            IndexedDB, applying actions, undo
src/components/                          UI (list, swipe row, mic, sign-in)
public/sw.js                             Service worker (offline viewing)
```

## License

[MIT](LICENSE)
