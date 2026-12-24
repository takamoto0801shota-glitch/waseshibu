"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { isIntentionalHomeNavigationAllowed } from "@/lib/homeNavigation";
import { studyEndPushCopy } from "@/lib/notifications/studyEndRewardMessages";
import {
  cancelStudyEndNotification,
  retryNotificationSchedule,
  scheduleStudyEndNotification,
} from "@/lib/notifications/notificationService";
import { useAppStore } from "@/store/useAppStore";
import { useServerPushAllowed } from "@/hooks/useServerPushAllowed";

/** 終了 Push が届くまで待つ猶予 */
const END_NOTICE_GRACE_MS = 120_000;
const GAP_FILL_MS = 60_000;
const STUDY_END_RETURN_URL = "/complete";

function resolveStudyMinutes(endsAt: number): number {
  const s = useAppStore.getState();
  if (
    s.studyTimingMode === "timer" &&
    s.studyTimerDurationMinutes != null &&
    Number.isFinite(s.studyTimerDurationMinutes)
  ) {
    return Math.max(1, Math.round(s.studyTimerDurationMinutes));
  }
  if (
    s.currentBlock?.type === "study" &&
    s.currentBlock.durationMinutes != null &&
    Number.isFinite(s.currentBlock.durationMinutes)
  ) {
    return Math.max(1, Math.round(s.currentBlock.durationMinutes));
  }
  if (s.studyingStartedAt != null && Number.isFinite(endsAt)) {
    return Math.max(1, Math.round((endsAt - s.studyingStartedAt) / 60_000));
  }
  return 1;
}

function resolveStudyEndPushCopy(endsAt: number): {
  title: string;
  body: string;
} {
  const minutes = resolveStudyMinutes(endsAt);
  return studyEndPushCopy({ minutes });
}

/**
 * 勉強終了時刻をサーバーに予約。
 * 勉強が生きている間は画面離脱・一時停止でも cancel しない。
 * returnUrl は /complete（リワード再生）。
 */
export function useStudyEndPushSync(): void {
  const pathname = usePathname();
  const serverPushAllowed = useServerPushAllowed();
  const currentBlock = useAppStore((s) => s.currentBlock);
  const isRunning = useAppStore((s) => s.isRunning);
  const timerEndsAt = useAppStore((s) => s.timerEndsAt);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyTimingMode = useAppStore((s) => s.studyTimingMode);
  const studyTimerEndsAt = useAppStore((s) => s.studyTimerEndsAt);
  const studyTimerEnded = useAppStore((s) => s.studyTimerEnded);
  const lastScheduled = useRef<number | null>(null);
  const [, bumpHomeNav] = useState(0);

  useEffect(() => {
    const onEnd = () => bumpHomeNav((n) => n + 1);
    window.addEventListener("astrofocus:home-nav-window-end", onEnd);
    return () =>
      window.removeEventListener("astrofocus:home-nav-window-end", onEnd);
  }, []);

  const isStudyBlock = currentBlock?.type === "study";
  const inFreeTimeBlock = currentBlock?.type === "reward";
  const v4TimerEndsAt =
    isStudying &&
    !inFreeTimeBlock &&
    studyTimingMode === "timer" &&
    !studyTimerEnded &&
    studyTimerEndsAt != null &&
    studyTimerEndsAt > Date.now()
      ? studyTimerEndsAt
      : null;

  const roadmapEndsAt =
    isStudyBlock && timerEndsAt != null && timerEndsAt > Date.now()
      ? timerEndsAt
      : null;

  const activeEndsAt = v4TimerEndsAt ?? roadmapEndsAt;

  const studyEndPushAlive =
    activeEndsAt != null && !isIntentionalHomeNavigationAllowed();

  useEffect(() => {
    if (!serverPushAllowed) return;
    if (!studyEndPushAlive || activeEndsAt == null) return;
    if (lastScheduled.current === activeEndsAt) return;

    let cancelled = false;
    void (async () => {
      const copy = resolveStudyEndPushCopy(activeEndsAt);
      const ok = await retryNotificationSchedule(
        () =>
          scheduleStudyEndNotification(
            activeEndsAt,
            copy.title,
            copy.body,
            STUDY_END_RETURN_URL
          ),
        () => cancelled
      );
      if (!cancelled && ok) lastScheduled.current = activeEndsAt;
    })();

    return () => {
      cancelled = true;
    };
  }, [studyEndPushAlive, activeEndsAt, serverPushAllowed]);

  useEffect(() => {
    if (!serverPushAllowed) return;
    if (!studyEndPushAlive || activeEndsAt == null) return;
    const id = window.setInterval(() => {
      const copy = resolveStudyEndPushCopy(activeEndsAt);
      void scheduleStudyEndNotification(
        activeEndsAt,
        copy.title,
        copy.body,
        STUDY_END_RETURN_URL
      ).then((ok) => {
        if (ok) lastScheduled.current = activeEndsAt;
      });
    }, GAP_FILL_MS);
    return () => window.clearInterval(id);
  }, [studyEndPushAlive, activeEndsAt, serverPushAllowed]);

  useEffect(() => {
    if (!serverPushAllowed) return;
    if (studyEndPushAlive) return;

    if (isIntentionalHomeNavigationAllowed()) {
      lastScheduled.current = null;
      void cancelStudyEndNotification({ includeServer: true });
      return;
    }

    const scheduledEnd = lastScheduled.current;
    if (scheduledEnd == null) return;

    if (scheduledEnd <= Date.now()) {
      const pageVisible =
        typeof document !== "undefined" &&
        document.visibilityState === "visible";
      const onEndScreen =
        (pathname.startsWith("/session") || pathname.startsWith("/complete")) &&
        (studyTimerEnded || (!isStudyBlock && isStudying));

      if (onEndScreen && studyTimerEnded && pageVisible) {
        const graceLeft = Math.max(0, scheduledEnd + 22_000 - Date.now());
        const id = window.setTimeout(() => {
          lastScheduled.current = null;
          void cancelStudyEndNotification({ includeServer: true });
        }, graceLeft);
        return () => window.clearTimeout(id);
      }

      const graceLeft = Math.max(
        0,
        scheduledEnd + END_NOTICE_GRACE_MS - Date.now()
      );
      const id = window.setTimeout(() => {
        lastScheduled.current = null;
        void cancelStudyEndNotification({ includeServer: true });
      }, graceLeft);
      return () => window.clearTimeout(id);
    }

    lastScheduled.current = null;
    void cancelStudyEndNotification({ includeServer: true });
  }, [
    studyEndPushAlive,
    pathname,
    studyTimerEnded,
    isStudyBlock,
    isStudying,
    isRunning,
    serverPushAllowed,
  ]);
}
