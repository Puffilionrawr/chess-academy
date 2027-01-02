import { useCallback, useEffect, useRef, useState } from 'react';
import type { PieceColor, TimeControlId, TimeControlPreset } from '../types/chess';

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  {
    id: 'none',
    label: 'Tanpa Waktu',
    shortLabel: '∞',
    category: 'unlimited',
    initialMs: 0,
    incrementMs: 0,
  },
  {
    id: 'bullet_1_0',
    label: 'Bullet 1+0',
    shortLabel: '1+0',
    category: 'bullet',
    initialMs: 60_000,
    incrementMs: 0,
  },
  {
    id: 'blitz_3_2',
    label: 'Blitz 3+2',
    shortLabel: '3+2',
    category: 'blitz',
    initialMs: 180_000,
    incrementMs: 2_000,
  },
  {
    id: 'blitz_5_0',
    label: 'Blitz 5+0',
    shortLabel: '5+0',
    category: 'blitz',
    initialMs: 300_000,
    incrementMs: 0,
  },
  {
    id: 'rapid_10_0',
    label: 'Rapid 10+0',
    shortLabel: '10+0',
    category: 'rapid',
    initialMs: 600_000,
    incrementMs: 0,
  },
  {
    id: 'rapid_15_10',
    label: 'Rapid 15+10',
    shortLabel: '15+10',
    category: 'rapid',
    initialMs: 900_000,
    incrementMs: 10_000,
  },
];

export const LOW_TIME_THRESHOLD_MS = 20_000;

export function getTimeControlPreset(id: TimeControlId | undefined): TimeControlPreset {
  return TIME_CONTROL_PRESETS.find((p) => p.id === id) ?? TIME_CONTROL_PRESETS[0];
}

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 20_000) {
    const secs = Math.floor(clamped / 1000);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface PureClockSnapshot {
  whiteMs: number;
  blackMs: number;
  activeColor: PieceColor | null;
  flaggedColor: PieceColor | null;
}

/**
 * Pure deterministic clock tick helper (used both by hook and Vitest unit tests).
 */
export function advanceClockSnapshot(
  snapshot: PureClockSnapshot,
  elapsedMs: number
): PureClockSnapshot {
  if (!snapshot.activeColor || snapshot.flaggedColor || elapsedMs <= 0) {
    return snapshot;
  }
  if (snapshot.activeColor === 'w') {
    const nextW = Math.max(0, snapshot.whiteMs - elapsedMs);
    return {
      ...snapshot,
      whiteMs: nextW,
      flaggedColor: nextW <= 0 ? 'w' : null,
      activeColor: nextW <= 0 ? null : 'w',
    };
  }
  const nextB = Math.max(0, snapshot.blackMs - elapsedMs);
  return {
    ...snapshot,
    blackMs: nextB,
    flaggedColor: nextB <= 0 ? 'b' : null,
    activeColor: nextB <= 0 ? null : 'b',
  };
}

/**
 * Pure deterministic increment helper applied immediately when `movedColor` completes a move.
 */
export function applyMoveClockIncrement(
  snapshot: PureClockSnapshot,
  movedColor: PieceColor,
  incrementMs: number
): PureClockSnapshot {
  if (snapshot.flaggedColor) return snapshot;
  const nextColor: PieceColor = movedColor === 'w' ? 'b' : 'w';
  return {
    whiteMs: movedColor === 'w' ? snapshot.whiteMs + incrementMs : snapshot.whiteMs,
    blackMs: movedColor === 'b' ? snapshot.blackMs + incrementMs : snapshot.blackMs,
    activeColor: nextColor,
    flaggedColor: null,
  };
}

interface UseChessClockOptions {
  presetId: TimeControlId;
  /** Whether the clock is currently allowed to run (e.g. game started, not over, play tab active) */
  running: boolean;
  /** Side whose clock should currently tick */
  activeTurn: PieceColor;
  onTimeout: (flaggedColor: PieceColor) => void;
  onLowTime?: (color: PieceColor) => void;
}

export function useChessClock({
  presetId,
  running,
  activeTurn,
  onTimeout,
  onLowTime,
}: UseChessClockOptions) {
  const preset = getTimeControlPreset(presetId);
  const isTimed = preset.id !== 'none' && preset.initialMs > 0;

  const [whiteMs, setWhiteMs] = useState<number>(preset.initialMs);
  const [blackMs, setBlackMs] = useState<number>(preset.initialMs);
  const [flaggedColor, setFlaggedColor] = useState<PieceColor | null>(null);

  const whiteMsRef = useRef<number>(preset.initialMs);
  const blackMsRef = useRef<number>(preset.initialMs);
  const flaggedRef = useRef<PieceColor | null>(null);
  const lastTickPerfRef = useRef<number | null>(null);
  const lowTimeAlertedRef = useRef<{ w: boolean; b: boolean }>({ w: false, b: false });
  const onTimeoutRef = useRef(onTimeout);
  const onLowTimeRef = useRef(onLowTime);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    onLowTimeRef.current = onLowTime;
  }, [onLowTime]);

  const resetClock = useCallback((nextPresetId?: TimeControlId) => {
    const target = getTimeControlPreset(nextPresetId ?? presetId);
    whiteMsRef.current = target.initialMs;
    blackMsRef.current = target.initialMs;
    flaggedRef.current = null;
    lastTickPerfRef.current = null;
    lowTimeAlertedRef.current = { w: false, b: false };
    setWhiteMs(target.initialMs);
    setBlackMs(target.initialMs);
    setFlaggedColor(null);
  }, [presetId]);

  // Reset clocks whenever time control preset changes
  useEffect(() => {
    resetClock(presetId);
  }, [presetId, resetClock]);

  const applyIncrementForSide = useCallback(
    (movedColor: PieceColor) => {
      if (!isTimed || flaggedRef.current) return;
      // Flush elapsed time for `movedColor` before adding increment
      if (lastTickPerfRef.current !== null && running) {
        const now = performance.now();
        const delta = Math.max(0, now - lastTickPerfRef.current);
        lastTickPerfRef.current = now;
        if (movedColor === 'w') {
          whiteMsRef.current = Math.max(0, whiteMsRef.current - delta);
          if (whiteMsRef.current <= 0) {
            flaggedRef.current = 'w';
            setWhiteMs(0);
            setFlaggedColor('w');
            onTimeoutRef.current('w');
            return;
          }
        } else {
          blackMsRef.current = Math.max(0, blackMsRef.current - delta);
          if (blackMsRef.current <= 0) {
            flaggedRef.current = 'b';
            setBlackMs(0);
            setFlaggedColor('b');
            onTimeoutRef.current('b');
            return;
          }
        }
      }

      if (preset.incrementMs > 0) {
        if (movedColor === 'w') {
          whiteMsRef.current += preset.incrementMs;
          if (whiteMsRef.current >= LOW_TIME_THRESHOLD_MS) lowTimeAlertedRef.current.w = false;
          setWhiteMs(whiteMsRef.current);
        } else {
          blackMsRef.current += preset.incrementMs;
          if (blackMsRef.current >= LOW_TIME_THRESHOLD_MS) lowTimeAlertedRef.current.b = false;
          setBlackMs(blackMsRef.current);
        }
      }
      lastTickPerfRef.current = performance.now();
    },
    [isTimed, preset.incrementMs, running]
  );

  // High-precision performance.now() timer loop
  useEffect(() => {
    if (!isTimed || !running || flaggedRef.current) {
      lastTickPerfRef.current = null;
      return;
    }

    lastTickPerfRef.current = performance.now();
    const intervalId = window.setInterval(() => {
      if (flaggedRef.current || lastTickPerfRef.current === null) return;
      const now = performance.now();
      const elapsed = Math.max(0, now - lastTickPerfRef.current);
      lastTickPerfRef.current = now;

      if (activeTurn === 'w') {
        const next = Math.max(0, whiteMsRef.current - elapsed);
        whiteMsRef.current = next;
        setWhiteMs(next);
        if (next > 0 && next <= LOW_TIME_THRESHOLD_MS && !lowTimeAlertedRef.current.w) {
          lowTimeAlertedRef.current.w = true;
          onLowTimeRef.current?.('w');
        }
        if (next <= 0) {
          flaggedRef.current = 'w';
          setFlaggedColor('w');
          onTimeoutRef.current('w');
        }
      } else {
        const next = Math.max(0, blackMsRef.current - elapsed);
        blackMsRef.current = next;
        setBlackMs(next);
        if (next > 0 && next <= LOW_TIME_THRESHOLD_MS && !lowTimeAlertedRef.current.b) {
          lowTimeAlertedRef.current.b = true;
          onLowTimeRef.current?.('b');
        }
        if (next <= 0) {
          flaggedRef.current = 'b';
          setFlaggedColor('b');
          onTimeoutRef.current('b');
        }
      }
    }, 100);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isTimed, running, activeTurn]);

  return {
    preset,
    isTimed,
    whiteMs,
    blackMs,
    flaggedColor,
    isWhiteLow: isTimed && whiteMs > 0 && whiteMs <= LOW_TIME_THRESHOLD_MS,
    isBlackLow: isTimed && blackMs > 0 && blackMs <= LOW_TIME_THRESHOLD_MS,
    resetClock,
    applyIncrementForSide,
  };
}
