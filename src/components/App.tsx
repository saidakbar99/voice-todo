'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, sendText, sendVoice } from '@/lib/api';
import {
  applyActions,
  db,
  requestPersistentStorage,
  revert,
  seedIfEmpty,
  sortItems,
  type Change,
  type UndoLog,
} from '@/lib/db';
import { detectLang, dicts, type Dict } from '@/lib/i18n';
import { clearSecret, enterDemo, exitDemo, getMode } from '@/lib/session';
import type { Action, AppMode, Item, Lang, ListType, ParseResponse } from '@/lib/types';
import { LIMITS } from '@/lib/types';
import { useRecorder, type Recording } from '@/lib/useRecorder';
import { ItemRow } from './ItemRow';
import { SecretGate } from './SecretGate';

interface Toast {
  key: number;
  kind: 'info' | 'error';
  transcript?: string;
  changes: Change[];
  message?: string;
  undo?: UndoLog;
}

function describe(c: Change, t: Dict): string {
  switch (c.kind) {
    case 'add':
      return `+ ${c.label} ${c.list === 'shopping' ? t.toShopping : t.toTodo}`;
    case 'complete':
      return `✓ ${c.label}`;
    case 'uncomplete':
      return `↺ ${c.label}`;
    case 'delete':
      return `✕ ${c.label}`;
    case 'edit':
      return `✎ ${c.label}`;
    case 'clear':
      return `🗑 ${t.cleared(c.list, c.count)}`;
  }
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function App() {
  // undefined — ещё не прочитали localStorage, null — нужен вход.
  const [mode, setMode] = useState<AppMode | null | undefined>(undefined);
  const [lang, setLang] = useState<Lang>('ru');
  const t = dicts[lang];
  const [tab, setTab] = useState<ListType>('shopping');
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const items = useLiveQuery(() => db.items.toArray(), []);

  useEffect(() => {
    // Ссылка вида /?demo сразу открывает демо.
    const params = new URLSearchParams(window.location.search);
    if (params.has('demo') && getMode() !== 'owner' && getMode() !== 'demo') {
      enterDemo();
      return;
    }
    const detected = detectLang();
    document.documentElement.lang = detected;
    document.title = dicts[detected].appName;
    // localStorage и язык браузера доступны только после монтирования.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLang(detected);
    const m = getMode();
    setMode(m);
    if (m === 'demo') seedIfEmpty(dicts[detected].demoSeed);
    if (m === 'owner') requestPersistentStorage();
    if (params.has('demo')) window.history.replaceState(null, '', '/');
    const saved = localStorage.getItem('active-tab');
    if (saved === 'todo' || saved === 'shopping') setTab(saved);
  }, []);

  const limits = LIMITS[mode ?? 'owner'];
  const ctx = { lang, t };

  const switchTab = (t: ListType) => {
    setTab(t);
    localStorage.setItem('active-tab', t);
  };

  const showToast = useCallback((t: Omit<Toast, 'key'>) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ ...t, key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), t.kind === 'error' ? 6000 : 9000);
  }, []);

  const showError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        clearSecret();
        setMode(null);
        return;
      }
      showToast({
        kind: 'error',
        changes: [],
        message: err instanceof Error ? err.message : t.genericError,
      });
    },
    [showToast, t],
  );

  /** Применяет ответ сервера и показывает тост с кнопкой «Отменить». */
  const handleResult = useCallback(
    async (res: ParseResponse) => {
      const { undo, changes } = await applyActions(res.actions);
      showToast({
        kind: 'info',
        transcript: res.transcript,
        changes,
        message: res.message ?? (changes.length ? undefined : t.nothingChanged),
        undo: changes.length ? undo : undefined,
      });
    },
    [showToast, t],
  );

  /** Локальное действие (тап, свайп, «Очистить») с возможностью отмены. */
  const runLocal = useCallback(
    async (actions: Action[], silent = false) => {
      const { undo, changes } = await applyActions(actions);
      if (!silent && changes.length) showToast({ kind: 'info', changes, undo });
    },
    [showToast],
  );

  const submitRecording = useCallback(
    async (rec: Recording) => {
      if (rec.duration < 0.6) {
        showToast({ kind: 'error', changes: [], message: t.tooShort });
        return;
      }
      if (rec.blob.size > limits.maxAudioBytes) {
        const mb = Math.round(limits.maxAudioBytes / 1024 / 1024);
        showToast({ kind: 'error', changes: [], message: t.tooBig(mb) });
        return;
      }
      setBusy(true);
      try {
        await handleResult(await sendVoice(rec.blob, rec.duration, tab, { lang, t }));
      } catch (err) {
        showError(err);
      } finally {
        setBusy(false);
      }
    },
    [tab, handleResult, showError, showToast, limits, lang, t],
  );

  const recorder = useRecorder(limits.maxAudioSeconds, submitRecording);

  const onMic = async () => {
    if (busy) return;
    if (recorder.recording) {
      const rec = await recorder.stop();
      if (rec) await submitRecording(rec);
      return;
    }
    try {
      navigator.vibrate?.(30);
      await recorder.start();
    } catch (err) {
      const denied = err instanceof DOMException && err.name === 'NotAllowedError';
      showToast({
        kind: 'error',
        changes: [],
        message: denied ? t.micDenied : t.micFailed,
      });
    }
  };

  const onSubmitText = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    if (value.length > limits.maxTextChars) {
      showToast({
        kind: 'error',
        changes: [],
        message: t.tooLong(limits.maxTextChars),
      });
      return;
    }
    setBusy(true);
    try {
      await handleResult(await sendText(value, tab, ctx));
      setText('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        // Нет сети: добавляем как есть в активный список, чтобы ничего не потерять.
        await runLocal([{ type: 'add', list: tab, text: value.slice(0, 120) }], true);
        setText('');
        showToast({ kind: 'error', changes: [], message: t.offlineAdded });
      } else {
        showError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const onUndo = async () => {
    if (!toast?.undo) return;
    await revert(toast.undo);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(null);
  };

  if (mode === undefined) return <Skeleton />;
  if (mode === null) {
    return (
      <SecretGate
        lang={lang}
        t={t}
        onDone={() => {
          setMode('owner');
          requestPersistentStorage();
        }}
      />
    );
  }

  const all = items ?? [];
  const visible = sortItems(all.filter((i) => i.list === tab));
  const openCount = (l: ListType) => all.filter((i) => i.list === l && !i.done).length;
  const hasDone = visible.some((i) => i.done);

  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col">
      {/* Заголовок текущего списка */}
      <header className="pt-safe shrink-0 border-b border-line bg-bg/95 backdrop-blur">
        {mode === 'demo' && (
          <div className="flex items-center gap-2 border-b border-line bg-accent/10 px-4 py-1.5 text-sm">
            <span className="rounded-md bg-accent px-1.5 py-0.5 text-xs font-semibold text-bg">
              {t.demo.banner}
            </span>
            <span className="min-w-0 flex-1 truncate text-muted">{t.demo.bannerHint}</span>
            <button onClick={exitDemo} className="font-medium text-accent">
              {t.demo.exit}
            </button>
          </div>
        )}
        <h1 className="px-4 py-3 text-xl font-semibold">
          {t.tabs[tab]}
          {openCount(tab) > 0 && (
            <span className="ml-2 font-normal text-muted">{openCount(tab)}</span>
          )}
        </h1>
      </header>

      {/* Список */}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 pt-3">
        {items && visible.length === 0 && (
          <p className="mt-16 px-8 text-center text-muted">{t.empty[tab]}</p>
        )}
        <ul className="space-y-2">
          {visible.map((it) => (
            <ItemRow
              key={it.id}
              item={it}
              onToggle={(i: Item) =>
                runLocal([{ type: i.done ? 'uncomplete' : 'complete', id: i.id }], true)
              }
              onDelete={(i: Item) => runLocal([{ type: 'delete', id: i.id }])}
              deleteLabel={t.deleteLabel}
            />
          ))}
        </ul>
        {tab === 'shopping' && hasDone && (
          <button
            onClick={() => runLocal([{ type: 'clear_done', list: 'shopping' }])}
            className="mx-auto mt-5 block rounded-full border border-line px-5 py-2.5 text-sm text-muted active:bg-surface"
          >
            {t.clearBought}
          </button>
        )}
      </main>

      {/* Тост */}
      {toast && (
        <div className="pointer-events-none relative z-10 shrink-0 px-3">
          <div
            key={toast.key}
            role="status"
            className={`toast-in pointer-events-auto absolute inset-x-3 bottom-2 rounded-2xl border p-4 shadow-2xl ${
              toast.kind === 'error' ? 'border-red-900/60 bg-[#2a1416]' : 'border-line bg-surface-2'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1 space-y-1.5 text-[15px]">
                {toast.transcript && (
                  <p className="break-words italic text-muted">«{toast.transcript}»</p>
                )}
                {toast.changes.length > 0 && (
                  <ul className="space-y-0.5">
                    {toast.changes.map((c, i) => (
                      <li key={i} className="break-words">
                        {describe(c, t)}
                      </li>
                    ))}
                  </ul>
                )}
                {toast.message && (
                  <p className={toast.kind === 'error' ? 'text-red-300' : 'text-amber-200'}>
                    {toast.message}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <button
                  onClick={() => setToast(null)}
                  aria-label={t.close}
                  className="-mr-1 -mt-1 rounded-full p-1 text-muted"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                  </svg>
                </button>
                {toast.undo && (
                  <button
                    onClick={onUndo}
                    className="rounded-lg bg-accent/15 px-3 py-1.5 text-sm font-medium text-accent"
                  >
                    {t.undo}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Нижняя панель */}
      <footer className="pb-safe shrink-0 border-t border-line bg-bg">
        <form onSubmit={onSubmitText} className="flex items-center gap-2 px-3 pt-3">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={limits.maxTextChars}
            disabled={busy || recorder.recording}
            enterKeyHint="send"
            placeholder={t.inputPlaceholder}
            className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-base outline-none placeholder:text-muted/70 focus:border-accent disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!text.trim() || busy || recorder.recording}
            aria-label={t.send}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface text-accent disabled:text-muted disabled:opacity-50"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
            >
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>

        <nav
          className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-3 pb-3 pt-3"
          role="tablist"
        >
          <TabButton
            id="todo"
            active={tab === 'todo'}
            count={openCount('todo')}
            label={t.tabs.todo}
            onSelect={switchTab}
          />
          <div className="flex flex-col items-center">
            <div className="relative">
              {recorder.recording && (
                <>
                  <span className="mic-pulse absolute inset-0 rounded-full bg-red-500/40" />
                  <span className="mic-pulse mic-pulse-delay absolute inset-0 rounded-full bg-red-500/30" />
                </>
              )}
              <button
                onClick={onMic}
                disabled={busy}
                aria-label={recorder.recording ? t.micStop : t.micStart}
                className={`relative flex size-20 items-center justify-center rounded-full shadow-lg transition-transform active:scale-95 disabled:opacity-80 ${
                  recorder.recording ? 'bg-red-500 text-white' : 'bg-accent text-bg'
                }`}
              >
                {busy ? (
                  <span className="size-8 animate-spin rounded-full border-[3px] border-current border-t-transparent" />
                ) : recorder.recording ? (
                  <span className="size-7 rounded-md bg-white" />
                ) : (
                  <svg viewBox="0 0 24 24" className="size-9" fill="currentColor">
                    <path d="M12 14.5a3.5 3.5 0 0 0 3.5-3.5V5.5a3.5 3.5 0 1 0-7 0V11a3.5 3.5 0 0 0 3.5 3.5Z" />
                    <path
                      d="M18.5 11a6.5 6.5 0 0 1-13 0M12 17.5V21M8.5 21h7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </button>
            </div>
            <p className="mt-1.5 h-5 whitespace-nowrap text-xs tabular-nums text-muted">
              {busy
                ? t.processing
                : recorder.recording
                  ? `${fmtTime(recorder.elapsed)} / ${fmtTime(limits.maxAudioSeconds)}`
                  : t.micHint}
            </p>
          </div>
          <TabButton
            id="shopping"
            active={tab === 'shopping'}
            count={openCount('shopping')}
            label={t.tabs.shopping}
            onSelect={switchTab}
          />
        </nav>
      </footer>
    </div>
  );
}

/** Каркас без текста: попадает в статический HTML и рисуется до загрузки JS. */
function Skeleton() {
  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col" aria-hidden>
      <header className="pt-safe shrink-0 border-b border-line">
        <div className="h-[52px]" />
      </header>
      <main className="min-h-0 flex-1" />
      <footer className="pb-safe shrink-0 border-t border-line">
        <div className="flex items-center gap-2 px-3 pt-3">
          <div className="h-11 flex-1 rounded-xl border border-line bg-surface" />
          <div className="size-11 rounded-xl bg-surface" />
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-3 pb-3 pt-3">
          <div className="h-[68px] rounded-2xl" />
          <div className="flex flex-col items-center">
            <div className="size-20 rounded-full bg-accent" />
            <div className="mt-1.5 h-5" />
          </div>
          <div className="h-[68px] rounded-2xl" />
        </div>
      </footer>
    </div>
  );
}

const TAB_ICONS: Record<ListType, React.ReactNode> = {
  todo: <path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />,
  shopping: (
    <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6.2M9 20.5h.01M17 20.5h.01" />
  ),
};

interface TabButtonProps {
  id: ListType;
  active: boolean;
  count: number;
  label: string;
  onSelect: (id: ListType) => void;
}

/** Вкладка в нижней панели — под большим пальцем. */
function TabButton({ id, active, count, label, onSelect }: TabButtonProps) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={() => onSelect(id)}
      className={`flex h-[68px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors ${
        active ? 'bg-surface text-fg' : 'text-muted active:bg-surface/60'
      }`}
    >
      <span className="relative">
        <svg
          viewBox="0 0 24 24"
          className={`size-6 ${active ? 'text-accent' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {TAB_ICONS[id]}
        </svg>
        {count > 0 && (
          <span
            className={`absolute -right-3.5 -top-2 min-w-5 rounded-full px-1 text-center text-xs font-semibold leading-5 ${
              active ? 'bg-accent text-bg' : 'bg-line-strong text-fg'
            }`}
          >
            {count}
          </span>
        )}
      </span>
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}
