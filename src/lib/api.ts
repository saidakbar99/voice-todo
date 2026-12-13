import { snapshot } from './db';
import type { Dict } from './i18n';
import { getSecret, isDemo } from './session';
import type { Lang, ListType, ParseResponse } from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Ctx {
  lang: Lang;
  t: Dict;
}

async function request<T>(
  path: string,
  init: RequestInit,
  { lang, t }: Ctx,
  secret = getSecret(),
): Promise<T> {
  const headers: Record<string, string> = { 'x-lang': lang };
  if (secret) headers['x-app-secret'] = secret;
  else if (isDemo()) headers['x-app-mode'] = 'demo';

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { ...init.headers, ...headers } });
  } catch {
    throw new ApiError(0, t.noConnection);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    const msg =
      (data as { error?: string } | null)?.error ??
      (res.status === 429 ? t.rateLimit : t.serverError(res.status));
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export async function checkSecretRemote(secret: string, ctx: Ctx): Promise<void> {
  await request('/api/auth', { method: 'POST' }, ctx, secret);
}

export async function fetchDemoEnabled(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth', { cache: 'no-store' });
    const data = (await res.json()) as { demo?: boolean };
    return Boolean(data.demo);
  } catch {
    return false;
  }
}

export async function sendVoice(
  audio: Blob,
  duration: number,
  activeTab: ListType,
  ctx: Ctx,
): Promise<ParseResponse> {
  const form = new FormData();
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', audio, `voice.${ext}`);
  form.append('duration', String(duration));
  form.append('items', JSON.stringify(await snapshot()));
  form.append('activeTab', activeTab);
  return request<ParseResponse>('/api/voice', { method: 'POST', body: form }, ctx);
}

export async function sendText(text: string, activeTab: ListType, ctx: Ctx): Promise<ParseResponse> {
  return request<ParseResponse>(
    '/api/text',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, items: await snapshot(), activeTab }),
    },
    ctx,
  );
}
