'use client';

import { useEffect } from 'react';

/** Регистрирует service worker (только в production, чтобы не мешать dev-серверу). */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((err) => console.error('SW registration failed', err));
  }, []);
  return null;
}
