import { checkSecret, errorResponse } from '@/lib/server/http';

/** Проверка секрета при первом запуске. */
export async function POST(request: Request) {
  try {
    checkSecret(request);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
