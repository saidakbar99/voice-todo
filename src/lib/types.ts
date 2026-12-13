export type ListType = 'todo' | 'shopping';

export type Lang = 'ru' | 'en';

export type AppMode = 'owner' | 'demo';

export interface Item {
  id: string; // uuid
  list: ListType;
  text: string; // "Молоко"
  note?: string; // "2 литра", "обезжиренное"
  done: boolean;
  createdAt: number;
  doneAt?: number;
}

/** То, что клиент отправляет на сервер как текущий список. */
export type ItemSnapshot = Pick<Item, 'id' | 'list' | 'text' | 'note' | 'done'>;

export type Action =
  | { type: 'add'; list: ListType; text: string; note?: string }
  | { type: 'complete'; id: string }
  | { type: 'uncomplete'; id: string }
  | { type: 'delete'; id: string }
  | { type: 'edit'; id: string; text?: string; note?: string }
  | { type: 'clear_done'; list: ListType };

export interface ParseResponse {
  transcript: string;
  actions: Action[];
  message?: string;
}

export const LIST_TYPES: readonly ListType[] = ['todo', 'shopping'];

export interface Limits {
  maxAudioSeconds: number;
  maxAudioBytes: number;
  maxTextChars: number;
  maxItems: number;
}

export const LIMITS: Record<AppMode, Limits> = {
  owner: {
    maxAudioSeconds: 60,
    maxAudioBytes: 5 * 1024 * 1024,
    maxTextChars: 1000,
    maxItems: 500,
  },
  // Демо для посетителей: короче и меньше, чтобы не съедать бесплатный лимит Groq.
  demo: {
    maxAudioSeconds: 20,
    maxAudioBytes: 1024 * 1024,
    maxTextChars: 200,
    maxItems: 60,
  },
};
