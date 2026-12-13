import { transcribe } from '@/lib/server/groq';
import { checkSecret, errorResponse, HttpError, parseItems, parseList } from '@/lib/server/http';
import { parseCommand } from '@/lib/server/parse';
import { LIMITS, type ParseResponse } from '@/lib/types';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    checkSecret(request);

    const length = Number(request.headers.get('content-length') ?? 0);
    if (length > LIMITS.maxAudioBytes + 256 * 1024) {
      throw new HttpError(413, 'Запись больше 5 МБ');
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new HttpError(400, 'Ожидался multipart/form-data');
    }

    const audio = form.get('audio');
    if (!(audio instanceof Blob) || audio.size === 0) {
      throw new HttpError(400, 'Нет аудио');
    }
    if (audio.size > LIMITS.maxAudioBytes) {
      throw new HttpError(413, 'Запись больше 5 МБ');
    }
    const duration = Number(form.get('duration') ?? 0);
    if (duration > LIMITS.maxAudioSeconds + 2) {
      throw new HttpError(413, 'Запись длиннее 60 секунд');
    }

    const items = parseItems(form.get('items'));
    const activeList = parseList(form.get('activeTab'));

    const type = audio.type || 'audio/webm';
    const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    const transcript = await transcribe(audio, `audio.${ext}`);

    if (!transcript) {
      const body: ParseResponse = { transcript: '', actions: [], message: 'Ничего не расслышал' };
      return Response.json(body);
    }

    const { actions, message } = await parseCommand(transcript, items, activeList);
    const body: ParseResponse = { transcript, actions, ...(message ? { message } : {}) };
    return Response.json(body);
  } catch (err) {
    return errorResponse(err);
  }
}
