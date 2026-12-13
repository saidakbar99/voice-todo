import Dexie, { type EntityTable } from 'dexie';
import { isDemo } from './session';
import type { Action, Item, ItemSnapshot, ListType } from './types';

// Демо хранится в отдельной базе, чтобы не смешиваться с личными списками.
export const db = new Dexie(isDemo() ? 'voice-todo-demo' : 'voice-todo') as Dexie & {
  items: EntityTable<Item, 'id'>;
};

db.version(1).stores({
  items: 'id, list, done, createdAt',
});

/** Порядок на экране: незавершённые (старые сверху), затем выполненные (недавние сверху). */
export function sortItems(items: Item[]): Item[] {
  const open = items.filter((i) => !i.done).sort((a, b) => a.createdAt - b.createdAt);
  const done = items
    .filter((i) => i.done)
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  return [...open, ...done];
}

/** Снимок списков для сервера — в порядке, как на экране. */
export async function snapshot(): Promise<ItemSnapshot[]> {
  const all = await db.items.toArray();
  const lists: ListType[] = ['todo', 'shopping'];
  return lists.flatMap((list) =>
    sortItems(all.filter((i) => i.list === list)).map(({ id, list, text, note, done }) => ({
      id,
      list,
      text,
      note,
      done,
    })),
  );
}

/** Состояние пунктов до изменения: null — пункта не было (его создали). */
export type UndoLog = Map<string, Item | null>;

export type Change =
  | { kind: 'add'; label: string; list: ListType }
  | { kind: 'complete' | 'uncomplete' | 'delete' | 'edit'; label: string }
  | { kind: 'clear'; list: ListType; count: number };

export interface ApplyResult {
  undo: UndoLog;
  changes: Change[];
}

/** Применяет пакет действий атомарно и возвращает журнал для отката. */
export async function applyActions(actions: Action[]): Promise<ApplyResult> {
  const undo: UndoLog = new Map();
  const changes: Change[] = [];

  await db.transaction('rw', db.items, async () => {
    const remember = async (id: string) => {
      if (undo.has(id)) return;
      const prev = await db.items.get(id);
      undo.set(id, prev ? { ...prev } : null);
    };
    const label = (it: Item) => (it.note ? `${it.text} (${it.note})` : it.text);
    let t = Date.now();

    for (const a of actions) {
      switch (a.type) {
        case 'add': {
          const item: Item = {
            id: crypto.randomUUID(),
            list: a.list,
            text: a.text,
            note: a.note,
            done: false,
            createdAt: t++,
          };
          undo.set(item.id, null);
          await db.items.add(item);
          changes.push({ kind: 'add', label: label(item), list: a.list });
          break;
        }
        case 'complete':
        case 'uncomplete': {
          const it = await db.items.get(a.id);
          if (!it) break;
          await remember(it.id);
          const done = a.type === 'complete';
          await db.items.update(it.id, { done, doneAt: done ? t++ : undefined });
          changes.push({ kind: a.type, label: label(it) });
          break;
        }
        case 'delete': {
          const it = await db.items.get(a.id);
          if (!it) break;
          await remember(it.id);
          await db.items.delete(it.id);
          changes.push({ kind: 'delete', label: label(it) });
          break;
        }
        case 'edit': {
          const it = await db.items.get(a.id);
          if (!it) break;
          await remember(it.id);
          const patch: Partial<Item> = {};
          if (a.text) patch.text = a.text;
          if (a.note) patch.note = a.note;
          await db.items.update(it.id, patch);
          changes.push({ kind: 'edit', label: label({ ...it, ...patch }) });
          break;
        }
        case 'clear_done': {
          const done = (await db.items.where('list').equals(a.list).toArray()).filter(
            (i) => i.done,
          );
          for (const it of done) {
            await remember(it.id);
            await db.items.delete(it.id);
          }
          if (done.length) {
            changes.push({ kind: 'clear', list: a.list, count: done.length });
          }
          break;
        }
      }
    }
  });

  return { undo, changes };
}

/** Откатывает весь пакет действий. */
export async function revert(undo: UndoLog): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    for (const [id, prev] of undo) {
      if (prev) await db.items.put(prev);
      else await db.items.delete(id);
    }
  });
}

/** Примеры пунктов для первого входа в демо. */
export async function seedIfEmpty(seed: { list: ListType; text: string; note?: string }[]) {
  if ((await db.items.count()) > 0) return;
  const now = Date.now();
  await db.items.bulkAdd(
    seed.map((s, i) => ({
      id: crypto.randomUUID(),
      list: s.list,
      text: s.text,
      note: s.note,
      done: false,
      createdAt: now + i,
    })),
  );
}

/**
 * Просит браузер не удалять базу при нехватке места.
 * Chrome решает сам, без диалога; установленному PWA обычно разрешает.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
