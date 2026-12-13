import 'server-only';
import { HttpError } from './http';

const GROQ_BASE = 'https://api.groq.com/openai/v1';
export const WHISPER_MODEL = 'whisper-large-v3';
export const LLM_MODEL = 'openai/gpt-oss-120b';

function apiKey(): string {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new HttpError(500, 'На сервере не задан GROQ_API_KEY');
  return key;
}

/** Переводит ошибку Groq в понятную пользователю. */
async function groqError(res: Response): Promise<HttpError> {
  let detail = '';
  try {
    detail = await res.text();
  } catch {}
  console.error(`Groq ${res.status}: ${detail.slice(0, 500)}`);
  if (res.status === 429) return new HttpError(429, 'Лимит, попробуйте через минуту');
  if (res.status === 401 || res.status === 403)
    return new HttpError(502, 'Groq отклонил ключ API, проверьте GROQ_API_KEY');
  if (res.status === 413) return new HttpError(413, 'Запись слишком большая');
  return new HttpError(502, `Ошибка сервиса распознавания (${res.status})`);
}

async function groqFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${GROQ_BASE}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey()}`, ...init.headers },
      signal: AbortSignal.timeout(45_000),
    });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error('Groq fetch failed', e);
    throw new HttpError(504, 'Сервис распознавания не ответил, попробуйте ещё раз');
  }
}

// Частые «галлюцинации» Whisper на тишине.
const HALLUCINATIONS = [
  /^продолжение следует\.*$/i,
  /субтитры (сделал|создавал|подготовил)/i,
  /редактор субтитров/i,
  /спасибо за просмотр/i,
  /^список покупок и дел на русском языке\.?$/i,
];

export async function transcribe(audio: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.append('file', audio, filename);
  form.append('model', WHISPER_MODEL);
  // Язык не задаём: в речи бывают узбекские слова.
  form.append(
    'prompt',
    'Список покупок и дел на русском языке. Купить молоко, хлеб, яйца. Позвонить в банк. Иногда встречаются узбекские слова.',
  );
  form.append('response_format', 'json');
  form.append('temperature', '0');

  const res = await groqFetch('/audio/transcriptions', { method: 'POST', body: form });
  if (!res.ok) throw await groqError(res);
  const data = (await res.json()) as { text?: string };
  const text = (data.text ?? '').trim();
  if (HALLUCINATIONS.some((re) => re.test(text))) return '';
  return text;
}

interface ChatOptions {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
}

/** Запрос к LLM со строгой JSON-схемой. При отказе strict-режима повторяет в best-effort. */
export async function chatJson<T>({ system, user, schemaName, schema }: ChatOptions): Promise<T> {
  const call = (strict: boolean) =>
    groqFetch('/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.2,
        reasoning_effort: 'low',
        response_format: {
          type: 'json_schema',
          json_schema: { name: schemaName, strict, schema },
        },
      }),
    });

  let res = await call(true);
  if (res.status === 400) {
    console.warn('Strict structured output failed, retrying best-effort:', await res.text());
    res = await call(false);
  }
  if (!res.ok) throw await groqError(res);

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content ?? '';
  try {
    return JSON.parse(content) as T;
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {}
    }
    console.error('LLM returned non-JSON:', content.slice(0, 500));
    throw new HttpError(502, 'Не удалось разобрать ответ модели, попробуйте ещё раз');
  }
}
