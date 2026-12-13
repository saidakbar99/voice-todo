'use client';

import { useRef, useState } from 'react';
import type { Item } from '@/lib/types';

const DELETE_THRESHOLD = 96;

interface Props {
  item: Item;
  onToggle: (item: Item) => void;
  onDelete: (item: Item) => void;
  deleteLabel: string;
}

/** Пункт списка: тап — переключить галочку, свайп влево — удалить. */
export function ItemRow({ item, onToggle, onDelete, deleteLabel }: Props) {
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const mode = useRef<'idle' | 'swipe' | 'scroll'>('idle');

  const onPointerDown = (e: React.PointerEvent) => {
    if (leaving) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    mode.current = 'idle';
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (mode.current === 'idle') {
      if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) {
        mode.current = 'swipe';
        setDragging(true);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } else if (Math.abs(my) > 10) {
        mode.current = 'scroll';
      }
    }
    if (mode.current === 'swipe') setDx(Math.min(0, mx));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    setDragging(false);
    if (!s) return;
    if (mode.current === 'swipe') {
      if (dx < -DELETE_THRESHOLD) {
        setLeaving(true);
        setDx(-window.innerWidth);
        setTimeout(() => onDelete(item), 180);
      } else {
        setDx(0);
      }
    } else if (mode.current === 'idle' && e.type === 'pointerup') {
      onToggle(item);
    }
    mode.current = 'idle';
  };

  const onPointerCancel = () => {
    start.current = null;
    mode.current = 'idle';
    setDragging(false);
    setDx(0);
  };

  const armed = dx < -DELETE_THRESHOLD;

  return (
    <li className="relative overflow-hidden rounded-2xl">
      <div
        className={`absolute inset-0 flex items-center justify-end pr-5 text-sm font-medium transition-colors ${
          armed ? 'bg-red-600 text-white' : 'bg-red-900/50 text-red-200'
        }`}
        aria-hidden
      >
        {deleteLabel}
      </div>
      <div
        role="checkbox"
        aria-checked={item.done}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            onToggle(item);
          }
          if (e.key === 'Delete') onDelete(item);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        style={{
          transform: `translateX(${dx}px)`,
          transition: dragging ? 'none' : 'transform 180ms ease-out',
          touchAction: 'pan-y',
        }}
        className="relative flex min-h-14 cursor-pointer select-none items-center gap-3 bg-surface px-4 py-3"
      >
        <span
          className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
            item.done ? 'border-accent bg-accent opacity-45' : 'border-line-strong'
          }`}
        >
          {item.done && (
            <svg viewBox="0 0 24 24" className="size-4 text-bg" fill="none" stroke="currentColor" strokeWidth={3.5}>
              <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
        <span className={`min-w-0 flex-1 ${item.done ? 'opacity-45' : ''}`}>
          <span className={`block break-words text-[17px] leading-snug ${item.done ? 'line-through' : ''}`}>
            {item.text}
          </span>
          {item.note && <span className="block break-words text-sm text-muted">{item.note}</span>}
        </span>
      </div>
    </li>
  );
}
