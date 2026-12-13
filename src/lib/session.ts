import type { AppMode } from './types';

const SECRET_KEY = 'app-secret';
const DEMO_KEY = 'demo-mode';

const ls = () => (typeof window === 'undefined' ? null : window.localStorage);

export const getSecret = () => ls()?.getItem(SECRET_KEY) ?? null;
export const setSecret = (s: string) => ls()?.setItem(SECRET_KEY, s);
export const clearSecret = () => ls()?.removeItem(SECRET_KEY);

export const isDemo = () => ls()?.getItem(DEMO_KEY) === '1';

/** Текущий режим: владелец (есть секрет), демо или null — нужен вход. */
export function getMode(): AppMode | null {
  if (getSecret()) return 'owner';
  if (isDemo()) return 'demo';
  return null;
}

/** Смена режима меняет базу IndexedDB, поэтому страница перезагружается. */
export function enterDemo() {
  ls()?.setItem(DEMO_KEY, '1');
  window.location.replace('/');
}

export function exitDemo() {
  ls()?.removeItem(DEMO_KEY);
  window.location.replace('/');
}
