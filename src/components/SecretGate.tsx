'use client';

import { useState } from 'react';
import { ApiError, checkSecretRemote, setSecret } from '@/lib/api';

export function SecretGate({ onDone }: { onDone: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const secret = value.trim();
    if (!secret) return;
    setBusy(true);
    setError('');
    try {
      await checkSecretRemote(secret);
      setSecret(secret);
      onDone();
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Секрет не подошёл'
          : err instanceof Error
            ? err.message
            : 'Ошибка',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Голосовые списки</h1>
          <p className="text-sm text-muted">
            Введите секрет приложения. Он сохранится на этом устройстве.
          </p>
        </div>
        <input
          type="password"
          autoFocus
          autoComplete="current-password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Секрет"
          className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-base outline-none focus:border-accent"
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={busy || !value.trim()}
          className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-bg disabled:opacity-50"
        >
          {busy ? 'Проверяю…' : 'Войти'}
        </button>
      </form>
    </main>
  );
}
