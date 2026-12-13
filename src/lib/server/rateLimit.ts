import 'server-only';

/**
 * Простой лимит запросов в памяти для демо-режима.
 * На Vercel экземпляры функции переиспользуются, но не гарантированно,
 * поэтому это защита «от случайного злоупотребления», а не жёсткая квота.
 */
const PER_IP = { max: 12, windowMs: 10 * 60_000 };
const GLOBAL = { max: 150, windowMs: 60 * 60_000 };

const hits = new Map<string, number[]>();

function take(key: string, max: number, windowMs: number, now: number): boolean {
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  return true;
}

export function clientIp(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/** true — запрос разрешён. */
export function takeDemoQuota(request: Request): boolean {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  // Сначала проверяем IP, чтобы один посетитель не расходовал общий лимит.
  if (!take(`ip:${clientIp(request)}`, PER_IP.max, PER_IP.windowMs, now)) return false;
  return take('global', GLOBAL.max, GLOBAL.windowMs, now);
}
