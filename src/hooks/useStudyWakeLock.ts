"use client";

import { useWakeLock } from "@/hooks/useWakeLock";
import { useAppStore } from "@/store/useAppStore";

/**
 * タイマー稼働中は Screen Wake Lock を張る。
 * - V4 勉強: studyingStartedAt が生きている（目標終了後の超過計測中も含む）
 * - ロードマップ勉強ブロック / 自由時間（reward）: isRunning
 * 一時停止・終了では外す。Push 予約ロジックには触れない。
 */
export function useStudyWakeLock(): void {
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const isRunning = useAppStore((s) => s.isRunning);
  const currentBlock = useAppStore((s) => s.currentBlock);

  const keepAwake =
    (isStudying && studyingStartedAt != null) ||
    (isRunning &&
      (currentBlock?.type === "study" || currentBlock?.type === "reward"));

  useWakeLock(keepAwake);
}
