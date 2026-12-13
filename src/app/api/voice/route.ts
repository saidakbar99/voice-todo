import { transcribe } from '@/lib/server/groq';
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

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const session = authorize(request);
    const { limits, lang } = session;
    const mb = Math.round(limits.maxAudioBytes / 1024 / 1024);
    const tooBig = () => new HttpError(413, `Запись больше ${mb} МБ`, `Recording is over ${mb} MB`);

    const length = Number(request.headers.get('content-length') ?? 0);
    if (length > limits.maxAudioBytes + 256 * 1024) throw tooBig();

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new HttpError(400, 'Ожидался multipart/form-data', 'Expected multipart/form-data');
    }

    const audio = form.get('audio');
    if (!(audio instanceof Blob) || audio.size === 0) {
      throw new HttpError(400, 'Нет аудио', 'No audio');
    }
    if (audio.size > limits.maxAudioBytes) throw tooBig();
    const duration = Number(form.get('duration') ?? 0);
    if (duration > limits.maxAudioSeconds + 2) {
      throw new HttpError(
        413,
        `Запись длиннее ${limits.maxAudioSeconds} секунд`,
        `Recording is longer than ${limits.maxAudioSeconds} seconds`,
      );
    }

    const items = parseItems(form.get('items'), limits);
    const activeList = parseList(form.get('activeTab'));

    const type = audio.type || 'audio/webm';
    const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    const transcript = await transcribe(audio, `audio.${ext}`, session);

    if (!transcript) {
      const body: ParseResponse = {
        transcript: '',
        actions: [],
        message: lang === 'en' ? "Didn't catch that" : 'Ничего не расслышал',
      };
      return Response.json(body);
    }

    const { actions, message } = await parseCommand(transcript, items, activeList, session);
    const body: ParseResponse = { transcript, actions, ...(message ? { message } : {}) };
    return Response.json(body);
  } catch (err) {
    return errorResponse(err, getLang(request));
  }
}
