import { connection } from 'next/server';
import { authorize, demoEnabled, errorResponse, getLang } from '@/lib/server/http';

/** Доступен ли демо-режим (для кнопки на экране входа). */
export async function GET() {
  await connection();
  return Response.json({ demo: demoEnabled() });
}

/** Проверка секрета при первом запуске. */
export async function POST(request: Request) {
  try {
    authorize(request, { countQuota: false });
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err, getLang(request));
  }
}
