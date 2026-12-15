"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { isSessionTimerDisplayPath } from "@/lib/activeSessionPath";
import { useAppStore } from "@/store/useAppStore";

/** タイマー0到達時にブロックを進める（タイマー表示画面上のみ） */
export function useAutoAdvanceSession() {
  const pathname = usePathname();
  const plan = useAppStore((s) => s.plan);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const remainingSeconds = useAppStore((s) => s.remainingSeconds);
  const isRunning = useAppStore((s) => s.isRunning);
  const completeStudyBlock = useAppStore((s) => s.completeStudyBlock);
  const completeRewardBlock = useAppStore((s) => s.completeRewardBlock);
  const advancedRef = useRef<string | null>(null);
  const onTimerScreen = isSessionTimerDisplayPath(pathname ?? "");

  useEffect(() => {
    advancedRef.current = null;
  }, [currentBlock?.id]);

  useEffect(() => {
    if (!onTimerScreen) return;
    if (!plan || !currentBlock || isRunning || remainingSeconds > 0) return;

    const key = `${currentBlock.id}:${remainingSeconds}`;
    if (advancedRef.current === key) return;
    advancedRef.current = key;

    if (currentBlock.type === "study") {
      completeStudyBlock();
    } else if (currentBlock.type === "reward") {
      completeRewardBlock();
    }
  }, [
    onTimerScreen,
    plan,
    currentBlock,
    isRunning,
    remainingSeconds,
    completeStudyBlock,
    completeRewardBlock,
  ]);
}
