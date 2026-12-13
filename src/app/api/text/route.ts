import {
  authorize,
  errorResponse,
  getLang,
  HttpError,
  parseItems,
  parseList,
} from '@/lib/server/http';
import { parseCommand } from '@/lib/server/parse';
import type { ParseResponse } from '@/lib/types';

export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const session = authorize(request);
    const { limits } = session;

    let body: { text?: unknown; items?: unknown; activeTab?: unknown };
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Ожидался JSON', 'Expected JSON');
    }

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpError(400, 'Пустой текст', 'Empty text');
    if (text.length > limits.maxTextChars) {
      throw new HttpError(
        413,
        `Текст длиннее ${limits.maxTextChars} символов`,
        `Text is longer than ${limits.maxTextChars} characters`,
      );
    }

    const items = parseItems(body.items, limits);
    const activeList = parseList(body.activeTab);

    const { actions, message } = await parseCommand(text, items, activeList, session);
    const result: ParseResponse = { transcript: text, actions, ...(message ? { message } : {}) };
    return Response.json(result);
  } catch (err) {
    return errorResponse(err, getLang(request));
  }
}
