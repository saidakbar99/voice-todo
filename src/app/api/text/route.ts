import { checkSecret, errorResponse, HttpError, parseItems, parseList } from '@/lib/server/http';
import { parseCommand } from '@/lib/server/parse';
import { LIMITS, type ParseResponse } from '@/lib/types';

export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    checkSecret(request);

    let body: { text?: unknown; items?: unknown; activeTab?: unknown };
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Ожидался JSON');
    }

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpError(400, 'Пустой текст');
    if (text.length > LIMITS.maxTextChars) {
      throw new HttpError(413, `Текст длиннее ${LIMITS.maxTextChars} символов`);
    }

    const items = parseItems(body.items);
    const activeList = parseList(body.activeTab);

    const { actions, message } = await parseCommand(text, items, activeList);
    const result: ParseResponse = { transcript: text, actions, ...(message ? { message } : {}) };
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
