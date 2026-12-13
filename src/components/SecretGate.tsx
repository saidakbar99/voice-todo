'use client';

import { useEffect, useState } from 'react';
import { ApiError, checkSecretRemote, fetchDemoEnabled } from '@/lib/api';
import type { Dict } from '@/lib/i18n';
import { enterDemo, setSecret } from '@/lib/session';
import type { Lang } from '@/lib/types';

interface Props {
  lang: Lang;
  t: Dict;
  onDone: () => void;
}

export function SecretGate({ lang, t, onDone }: Props) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    fetchDemoEnabled().then(setDemo);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const secret = value.trim();
    if (!secret) return;
    setBusy(true);
    setError('');
    try {
      await checkSecretRemote(secret, { lang, t });
      setSecret(secret);
      onDone();
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? t.gate.wrong
          : err instanceof Error
            ? err.message
            : t.genericError,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6">
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold">{t.appName}</h1>
            <p className="text-sm text-muted">{t.gate.intro}</p>
          </div>
          <input
            type="password"
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t.gate.placeholder}
            className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-base outline-none focus:border-accent"
          />
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-bg disabled:opacity-50"
          >
            {busy ? t.gate.checking : t.gate.submit}
          </button>
        </form>

        {demo && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-sm text-muted">
              <span className="h-px flex-1 bg-line" />
              {t.gate.or}
              <span className="h-px flex-1 bg-line" />
            </div>
            <button
              type="button"
              onClick={enterDemo}
              className="w-full rounded-xl border border-accent/60 px-4 py-3 font-medium text-accent active:bg-accent/10"
            >
              {t.gate.tryDemo}
            </button>
            <p className="text-center text-xs text-muted">{t.gate.demoHint}</p>
          </div>
        )}
      </div>
    </main>
  );
}
