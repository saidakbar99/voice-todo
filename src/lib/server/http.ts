import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  LIMITS,
  LIST_TYPES,
  type AppMode,
  type ItemSnapshot,
  type Lang,
  type Limits,
  type ListType,
} from '@/lib/types';
import { takeDemoQuota } from './rateLimit';

/** Ошибка с сообщением для пользователя на двух языках. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public en: string = message,
  ) {
    super(message);
  }
}

export function getLang(request: Request): Lang {
  return request.headers.get('x-lang') === 'en' ? 'en' : 'ru';
}

export function errorResponse(err: unknown, lang: Lang): Response {
  if (err instanceof HttpError) {
    return Response.json({ error: lang === 'en' ? err.en : err.message }, { status: err.status });
  }
  console.error(err);
  return Response.json(
    { error: lang === 'en' ? 'Internal server error' : 'Внутренняя ошибка сервера' },
    { status: 500 },
  );
}

function digest(s: string) {
  return createHash('sha256').update(s).digest();
}

export const demoEnabled = () => process.env.DEMO_ENABLED === 'true';

export interface Session {
  mode: AppMode;
  lang: Lang;
  limits: Limits;
}

/**
 * Владелец — по заголовку x-app-secret. Посетитель — по x-app-mode: demo,
 * если демо включено (DEMO_ENABLED=true), с ограничением частоты запросов.
 */
export function authorize(request: Request, { countQuota = true } = {}): Session {
  const lang = getLang(request);
  const given = request.headers.get('x-app-secret');

  if (given) {
    const expected = process.env.APP_SECRET;
    if (!expected) {
      throw new HttpError(500, 'На сервере не задан APP_SECRET', 'APP_SECRET is not set on the server');
    }
    if (!timingSafeEqual(digest(given), digest(expected))) {
      throw new HttpError(401, 'Неверный секрет', 'Wrong secret');
    }
    return { mode: 'owner', lang, limits: LIMITS.owner };
  }

  if (request.headers.get('x-app-mode') === 'demo') {
    if (!demoEnabled()) {
      throw new HttpError(403, 'Демо-режим выключен', 'The demo is turned off');
    }
    if (countQuota && !takeDemoQuota(request)) {
      throw new HttpError(
        429,
        'Демо-лимит исчерпан, попробуйте позже',
        'Demo limit reached, please try again later',
      );
    }
    return { mode: 'demo', lang, limits: LIMITS.demo };
  }

  throw new HttpError(401, 'Неверный секрет', 'Wrong secret');
}

export function parseList(value: unknown, fallback: ListType = 'todo'): ListType {
  return LIST_TYPES.includes(value as ListType) ? (value as ListType) : fallback;
}

/** Валидирует присланный клиентом список пунктов. */
export function parseItems(raw: unknown, limits: Limits): ItemSnapshot[] {
  const bad = () => new HttpError(400, 'Некорректный список пунктов', 'Invalid item list');
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      throw bad();
    }
  }
  if (data == null) return [];
  if (!Array.isArray(data)) throw bad();
  if (data.length > limits.maxItems) {
    throw new HttpError(413, 'Слишком много пунктов в списке', 'Too many items in the list');
  }

  const items: ItemSnapshot[] = [];
  for (const it of data) {
    if (!it || typeof it !== 'object') continue;
    const { id, list, text, note, done } = it as Record<string, unknown>;
    if (typeof id !== 'string' || typeof text !== 'string') continue;
    if (!LIST_TYPES.includes(list as ListType)) continue;
    items.push({
      id: id.slice(0, 64),
      list: list as ListType,
      text: text.slice(0, 200),
      note: typeof note === 'string' && note ? note.slice(0, 200) : undefined,
      done: Boolean(done),
    });
  }
  return items;
}
