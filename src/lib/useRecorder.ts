'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from './types';

export interface Recording {
  blob: Blob;
  duration: number; // секунды
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

/**
 * Запись через MediaRecorder. start() — начать, stop() — закончить.
 * Через LIMITS.maxAudioSeconds запись останавливается сама и отдаётся в onAutoStop.
 */
export function useRecorder(onAutoStop: (rec: Recording) => void) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const resolveRef = useRef<((r: Recording | null) => void) | null>(null);
  const autoStopRef = useRef(onAutoStop);

  useEffect(() => {
    autoStopRef.current = onAutoStop;
  }, [onAutoStop]);

  const cleanup = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    recorderRef.current = null;
    setRecording(false);
  }, []);

  const finish = useCallback((): Promise<Recording | null> => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      rec.stop();
    });
  }, []);

  const start = useCallback(async () => {
    if (recorderRef.current) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: 32_000,
    });
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const duration = Math.min(
        (Date.now() - startedAtRef.current) / 1000,
        LIMITS.maxAudioSeconds,
      );
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || mimeType || 'audio/webm' });
      cleanup();
      const result = blob.size ? { blob, duration } : null;
      const resolve = resolveRef.current;
      resolveRef.current = null;
      if (resolve) resolve(result);
      else if (result) autoStopRef.current(result);
    };
    recorderRef.current = rec;
    startedAtRef.current = Date.now();
    setElapsed(0);
    rec.start(1000);
    setRecording(true);
    timerRef.current = setInterval(() => {
      const s = (Date.now() - startedAtRef.current) / 1000;
      setElapsed(Math.floor(s));
      if (s >= LIMITS.maxAudioSeconds && rec.state === 'recording') rec.stop();
    }, 250);
  }, [cleanup]);

  useEffect(() => cleanup, [cleanup]);

  return { recording, elapsed, start, stop: finish };
}
