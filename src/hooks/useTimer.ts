"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isSessionTimerDisplayPath } from "@/lib/activeSessionPath";
import { useAppStore } from "@/store/useAppStore";

/** 壁時計ベースで1秒ごとに残り時間を同期（タイマー表示画面のみ） */
export function useTimer() {
  const pathname = usePathname();
  const isRunning = useAppStore((s) => s.isRunning);
  const syncTimerFromWallClock = useAppStore((s) => s.syncTimerFromWallClock);
  const onTimerScreen = isSessionTimerDisplayPath(pathname ?? "");

  useEffect(() => {
    if (!isRunning || !onTimerScreen) return;

    syncTimerFromWallClock();
    const id = setInterval(() => {
      syncTimerFromWallClock();
    }, 1000);

    return () => clearInterval(id);
  }, [isRunning, onTimerScreen, syncTimerFromWallClock]);
}
