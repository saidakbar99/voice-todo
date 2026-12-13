import type { Lang, ListType } from './types';

/** Русский — для русско- и узбекоязычных браузеров, остальным — английский. */
export function detectLang(): Lang {
  if (typeof navigator === 'undefined') return 'ru';
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => /^(ru|uz|be|uk|kk)\b/i.test(l)) ? 'ru' : 'en';
}

const ru = {
  appName: 'Голосовые списки',
  tabs: { todo: 'Дела', shopping: 'Покупки' } as Record<ListType, string>,
  empty: {
    todo: 'Дел нет. Скажите, например: «надо позвонить в банк»',
    shopping: 'Список пуст. Скажите: «купить молоко и хлеб»',
  } as Record<ListType, string>,
  clearBought: 'Очистить купленное',
  deleteLabel: 'Удалить',
  inputPlaceholder: 'Или напишите: «молоко купил»',
  send: 'Отправить',
  close: 'Закрыть',
  undo: 'Отменить',
  micStart: 'Начать запись',
  micStop: 'Остановить запись',
  micHint: 'Нажмите и говорите',
  processing: 'Обрабатываю…',
  nothingChanged: 'Ничего не изменилось',
  tooShort: 'Слишком короткая запись',
  tooBig: (mb: number) => `Запись больше ${mb} МБ`,
  tooLong: (n: number) => `Не больше ${n} символов`,
  micDenied: 'Нет доступа к микрофону — разрешите его в настройках браузера',
  micFailed: 'Не удалось включить микрофон',
  offlineAdded: 'Нет сети — добавил текст как есть',
  noConnection: 'Нет соединения с сервером',
  rateLimit: 'Лимит, попробуйте через минуту',
  serverError: (s: number) => `Ошибка сервера (${s})`,
  genericError: 'Что-то пошло не так',
  toShopping: '→ покупки',
  toTodo: '→ дела',
  cleared: (list: ListType, n: number) =>
    `Очищено ${list === 'shopping' ? 'купленное' : 'выполненное'}: ${n}`,
  gate: {
    intro: 'Введите секрет приложения. Он сохранится на этом устройстве.',
    placeholder: 'Секрет',
    submit: 'Войти',
    checking: 'Проверяю…',
    wrong: 'Секрет не подошёл',
    or: 'или',
    tryDemo: 'Попробовать демо',
    demoHint: 'Без регистрации. Списки хранятся только в вашем браузере.',
  },
  demo: {
    banner: 'Демо',
    bannerHint: 'данные только в этом браузере',
    exit: 'Выйти',
    off: 'Демо-режим сейчас выключен',
  },
  demoSeed: [
    { list: 'shopping', text: 'Молоко', note: '2 литра' },
    { list: 'shopping', text: 'Хлеб' },
    { list: 'shopping', text: 'Яйца', note: '10 штук' },
    { list: 'todo', text: 'Позвонить в банк' },
    { list: 'todo', text: 'Записаться к стоматологу' },
  ] as { list: ListType; text: string; note?: string }[],
};

export type Dict = typeof ru;

const en: Dict = {
  appName: 'Voice Lists',
  tabs: { todo: 'To-do', shopping: 'Shopping' },
  empty: {
    todo: 'Nothing to do. Try saying: “I need to call the bank”',
    shopping: 'The list is empty. Try saying: “buy milk and bread”',
  },
  clearBought: 'Clear bought items',
  deleteLabel: 'Delete',
  inputPlaceholder: 'Or type: “got the milk”',
  send: 'Send',
  close: 'Close',
  undo: 'Undo',
  micStart: 'Start recording',
  micStop: 'Stop recording',
  micHint: 'Tap and speak',
  processing: 'Processing…',
  nothingChanged: 'Nothing changed',
  tooShort: 'Recording is too short',
  tooBig: (mb) => `Recording is over ${mb} MB`,
  tooLong: (n) => `${n} characters max`,
  micDenied: 'No microphone access — allow it in your browser settings',
  micFailed: 'Could not start the microphone',
  offlineAdded: 'Offline — added the text as is',
  noConnection: 'No connection to the server',
  rateLimit: 'Rate limit hit, try again in a minute',
  serverError: (s) => `Server error (${s})`,
  genericError: 'Something went wrong',
  toShopping: '→ shopping',
  toTodo: '→ to-do',
  cleared: (list, n) => `Cleared ${list === 'shopping' ? 'bought' : 'done'} items: ${n}`,
  gate: {
    intro: 'Enter the app secret. It will be saved on this device.',
    placeholder: 'Secret',
    submit: 'Sign in',
    checking: 'Checking…',
    wrong: 'Wrong secret',
    or: 'or',
    tryDemo: 'Try the demo',
    demoHint: 'No sign-up. Your lists stay in your browser only.',
  },
  demo: {
    banner: 'Demo',
    bannerHint: 'data stays in this browser',
    exit: 'Exit',
    off: 'The demo is turned off right now',
  },
  demoSeed: [
    { list: 'shopping', text: 'Milk', note: '2 liters' },
    { list: 'shopping', text: 'Bread' },
    { list: 'shopping', text: 'Eggs', note: 'a dozen' },
    { list: 'todo', text: 'Call the bank' },
    { list: 'todo', text: 'Book a dentist appointment' },
  ],
};

export const dicts: Record<Lang, Dict> = { ru, en };
