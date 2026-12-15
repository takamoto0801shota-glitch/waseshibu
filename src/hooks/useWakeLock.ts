"use client";

import { useEffect, useRef } from "react";

type WakeLockSentinelLike = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (
    type: "release",
    listener: () => void,
    options?: { once?: boolean }
  ) => void;
  removeEventListener: (type: "release", listener: () => void) => void;
};

function canRequestWakeLock(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "wakeLock" in navigator &&
    typeof (
      navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      }
    ).wakeLock?.request === "function"
  );
}

async function safeRelease(
  sentinel: WakeLockSentinelLike | null
): Promise<void> {
  if (!sentinel || sentinel.released) return;
  try {
    await sentinel.release();
  } catch {
    /* ignore double-release / UA quirks */
  }
}

/**
 * Screen Wake Lock。
 * `running === true` のあいだ画面スリープを抑止する。
 * 非対応・拒否時は何もしない（アプリは止めない）。
 */
export function useWakeLock(running: boolean): void {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const releaseListenerRef = useRef<(() => void) | null>(null);
  const runningRef = useRef(running);
  runningRef.current = running;

  useEffect(() => {
    let cancelled = false;
    let generation = 0;

    const clearHeld = async () => {
      const held = sentinelRef.current;
      const onRelease = releaseListenerRef.current;
      sentinelRef.current = null;
      releaseListenerRef.current = null;
      if (held && onRelease) {
        try {
          held.removeEventListener("release", onRelease);
        } catch {
          /* ignore */
        }
      }
      await safeRelease(held);
    };

    const acquire = async () => {
      if (cancelled || !runningRef.current) return;
      if (!canRequestWakeLock()) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }

      const current = sentinelRef.current;
      if (current && !current.released) return;
      if (current?.released) {
        sentinelRef.current = null;
        releaseListenerRef.current = null;
      }

      const gen = ++generation;
      try {
        const wakeLock = (
          navigator as Navigator & {
            wakeLock: {
              request: (type: "screen") => Promise<WakeLockSentinelLike>;
            };
          }
        ).wakeLock;
        const sentinel = await wakeLock.request("screen");
        if (cancelled || gen !== generation || !runningRef.current) {
          await safeRelease(sentinel);
          return;
        }

        const onRelease = () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
            releaseListenerRef.current = null;
          }
        };
        sentinel.addEventListener("release", onRelease);
        sentinelRef.current = sentinel;
        releaseListenerRef.current = onRelease;
      } catch {
        /* NotAllowedError / unsupported — keep app usable */
      }
    };

    if (running) {
      void acquire();
    } else {
      void clearHeld();
    }

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (!runningRef.current) return;
      void acquire();
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      cancelled = true;
      generation += 1;
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
      void clearHeld();
    };
  }, [running]);
}
