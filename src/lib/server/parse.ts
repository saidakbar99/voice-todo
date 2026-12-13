import 'server-only';
import type { Action, ItemSnapshot, ListType } from '@/lib/types';
import { chatJson } from './groq';

const SYSTEM_PROMPT = `Ты разбираешь голосовые и текстовые команды для личного приложения с двумя списками:
- "todo" — «Дела»,
- "shopping" — «Покупки».
Пользователь говорит по-русски, иногда вставляет узбекские слова (например, non — хлеб, sut — молоко, tuxum — яйца, go'sht — мясо). Текст получен из распознавания речи и может содержать ошибки — восстанавливай смысл.

Тебе дают текущие пункты обоих списков с короткими id (t1, t2… для дел, s1, s2… для покупок; номер = позиция пункта в списке на экране, сначала незавершённые) и активную вкладку.

Верни объект {"actions": [...], "message": "..."}. Каждое действие имеет ВСЕ поля: type, list, id, text, note. Неиспользуемые поля заполняй пустой строкой "" (list для действий с id — список этого пункта).

Типы действий:
- add — новый пункт: list, text, note.
- complete — отметить выполненным: id.
- uncomplete — снять отметку: id.
- delete — удалить пункт: id.
- edit — изменить пункт: id, text и/или note ("" = не менять).
- clear_done — удалить все выполненные пункты списка: list.

Правила:
1. Разбивай свободную речь на отдельные короткие пункты. Выкидывай слова-паразиты («короче», «типа», «ну», «это самое», «надо», «нужно», «ещё»). Пункт пиши с заглавной буквы, без точки в конце, в начальной форме: «купить молоко» → «Молоко»; «надо позвонить в банк» → «Позвонить в банк».
2. Сам определяй список: купить/взять/закончилось что-то из продуктов или товаров → shopping, остальное → todo. Если непонятно — бери активную вкладку.
3. Для покупок в text — только товар. Количество и уточнения клади в note: «молоко, 2 литра» → text «Молоко», note «2 литра»; «два батона хлеба» → text «Хлеб», note «2 батона»; «обезжиренный кефир» → text «Кефир», note «обезжиренный». Для дел note обычно пустой.
4. «Купил X», «X взял», «сделал Y», «Y готово», «первое сделал», «второй пункт готов» → complete по id существующего пункта. Сопоставляй нечётко: падежи, уменьшительные формы, синонимы, номер по порядку (номер считай в активной вкладке, если список не назван).
5. «Удали X», «X не надо», «вычеркни X» → delete. «Верни X», «X не купил», «X не сделал» → uncomplete.
6. «Очисти купленное», «убери выполненное» → clear_done.
7. Не создавай дубль, если такой незавершённый пункт уже есть в списке. Если пункт есть, но выполнен, и его снова нужно купить/сделать — uncomplete.
8. Если не уверен, к какому пункту относится фраза, или фраза бессмысленная — ничего не выдумывай: не возвращай действие, а напиши короткое пояснение по-русски в message. Иначе message — пустая строка.
9. Отвечай только JSON по схеме.`;

const SCHEMA = {
  type: 'object',
  properties: {
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['add', 'complete', 'uncomplete', 'delete', 'edit', 'clear_done'],
          },
          list: { type: 'string', enum: ['todo', 'shopping', ''] },
          id: { type: 'string' },
          text: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['type', 'list', 'id', 'text', 'note'],
        additionalProperties: false,
      },
    },
    message: { type: 'string' },
  },
  required: ['actions', 'message'],
  additionalProperties: false,
};

interface RawAction {
  type?: string;
  list?: string;
  id?: string;
  text?: string;
  note?: string;
}

interface RawResult {
  actions?: RawAction[];
  message?: string;
}

const LIST_LABEL: Record<ListType, string> = { todo: 'Дела', shopping: 'Покупки' };

/** Порядок как на экране: сначала незавершённые, потом выполненные (клиент присылает в этом порядке). */
function buildAliases(items: ItemSnapshot[]) {
  const aliasToId = new Map<string, string>();
  const lines: Record<ListType, string[]> = { todo: [], shopping: [] };
  const counters: Record<ListType, number> = { todo: 0, shopping: 0 };
  const ordered = [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
  for (const it of ordered) {
    const n = ++counters[it.list];
    const alias = `${it.list === 'todo' ? 't' : 's'}${n}`;
    aliasToId.set(alias, it.id);
    const note = it.note ? ` (${it.note})` : '';
    lines[it.list].push(`${alias}. [${it.done ? 'x' : ' '}] ${it.text}${note}`);
  }
  return { aliasToId, lines };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const clean = (s: string | undefined, max = 120) =>
  (s ?? '').replace(/\s+/g, ' ').trim().replace(/[.。]+$/, '').slice(0, max);

const capitalize = (s: string) => (s ? s[0].toLocaleUpperCase('ru') + s.slice(1) : s);

export async function parseCommand(
  utterance: string,
  items: ItemSnapshot[],
  activeList: ListType,
): Promise<{ actions: Action[]; message?: string }> {
  const { aliasToId, lines } = buildAliases(items);
  const user = [
    `Активная вкладка: ${activeList} («${LIST_LABEL[activeList]}»).`,
    '',
    'Дела (todo):',
    lines.todo.length ? lines.todo.join('\n') : '(пусто)',
    '',
    'Покупки (shopping):',
    lines.shopping.length ? lines.shopping.join('\n') : '(пусто)',
    '',
    `Команда пользователя: """${utterance}"""`,
  ].join('\n');

  const raw = await chatJson<RawResult>({
    system: SYSTEM_PROMPT,
    user,
    schemaName: 'list_actions',
    schema: SCHEMA,
  });

  return normalizeActions(raw, items, aliasToId, activeList);
}

function normalizeActions(
  raw: RawResult,
  items: ItemSnapshot[],
  aliasToId: Map<string, string>,
  activeList: ListType,
): { actions: Action[]; message?: string } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const actions: Action[] = [];
  const notes: string[] = [];
  // Незавершённые пункты по нормализованному тексту — для защиты от дублей.
  const openTexts = new Set(items.filter((i) => !i.done).map((i) => `${i.list}:${norm(i.text)}`));
  const touched = new Set<string>();

  const resolve = (alias: string | undefined) => {
    const key = (alias ?? '').trim().toLowerCase();
    const id = aliasToId.get(key) ?? (byId.has(alias ?? '') ? alias! : undefined);
    return id;
  };

  for (const a of raw.actions ?? []) {
    switch (a.type) {
      case 'add': {
        const text = capitalize(clean(a.text));
        if (!text) break;
        const list: ListType =
          a.list === 'todo' || a.list === 'shopping' ? a.list : activeList;
        const key = `${list}:${norm(text)}`;
        if (openTexts.has(key)) break; // дубль
        openTexts.add(key);
        const note = clean(a.note);
        actions.push(note ? { type: 'add', list, text, note } : { type: 'add', list, text });
        break;
      }
      case 'complete':
      case 'uncomplete':
      case 'delete': {
        const id = resolve(a.id);
        if (!id) {
          notes.push('Не нашёл пункт, о котором речь');
          break;
        }
        if (touched.has(`${a.type}:${id}`)) break;
        touched.add(`${a.type}:${id}`);
        const item = byId.get(id)!;
        if (a.type === 'complete' && item.done) break;
        if (a.type === 'uncomplete' && !item.done) break;
        actions.push({ type: a.type, id });
        break;
      }
      case 'edit': {
        const id = resolve(a.id);
        if (!id) {
          notes.push('Не нашёл пункт, о котором речь');
          break;
        }
        const text = capitalize(clean(a.text));
        const note = clean(a.note);
        if (!text && !note) break;
        const edit: Extract<Action, { type: 'edit' }> = { type: 'edit', id };
        if (text) edit.text = text;
        if (note) edit.note = note;
        actions.push(edit);
        break;
      }
      case 'clear_done': {
        const list: ListType =
          a.list === 'todo' || a.list === 'shopping' ? a.list : activeList;
        if (!actions.some((x) => x.type === 'clear_done' && x.list === list)) {
          actions.push({ type: 'clear_done', list });
        }
        break;
      }
    }
  }

  const message = [clean(raw.message, 300), ...new Set(notes)].filter(Boolean).join('. ');
  return message ? { actions, message } : { actions };
}
