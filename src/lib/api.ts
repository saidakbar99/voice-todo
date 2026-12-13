import { snapshot } from './db';
import type { ListType, ParseResponse } from './types';

const SECRET_KEY = 'app-secret';

export const getSecret = () =>
  typeof window === 'undefined' ? null : localStorage.getItem(SECRET_KEY);
export const setSecret = (s: string) => localStorage.setItem(SECRET_KEY, s);
export const clearSecret = () => localStorage.removeItem(SECRET_KEY);

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit, secret = getSecret()): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { ...init.headers, 'x-app-secret': secret ?? '' },
    });
  } catch {
    throw new ApiError(0, 'Нет соединения с сервером');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    const msg =
      (data as { error?: string } | null)?.error ??
      (res.status === 429 ? 'Лимит, попробуйте через минуту' : `Ошибка сервера (${res.status})`);
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export async function checkSecretRemote(secret: string): Promise<void> {
  await request('/api/auth', { method: 'POST' }, secret);
}

export async function sendVoice(
  audio: Blob,
  duration: number,
  activeTab: ListType,
): Promise<ParseResponse> {
  const form = new FormData();
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', audio, `voice.${ext}`);
  form.append('duration', String(duration));
  form.append('items', JSON.stringify(await snapshot()));
  form.append('activeTab', activeTab);
  return request<ParseResponse>('/api/voice', { method: 'POST', body: form });
}

export async function sendText(text: string, activeTab: ListType): Promise<ParseResponse> {
  return request<ParseResponse>('/api/text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, items: await snapshot(), activeTab }),
  });
}
