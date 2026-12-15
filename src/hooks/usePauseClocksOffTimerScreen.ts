"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  isSessionTimerDisplayPath,
  resolveForcedSessionReturnPath,
} from "@/lib/activeSessionPath";
import { isIntentionalHomeNavigationAllowed } from "@/lib/homeNavigation";
import { useAppStore } from "@/store/useAppStore";

/**
 * タイマー画面以外での内部時計の扱いだけ担当する。
 * Push の cancel / schedule は各 *NotificationSync に一本化（ここで消すと欠報する）。
 */
export function usePauseClocksOffTimerScreen(): void {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    if (isSessionTimerDisplayPath(pathname)) return;

    const state = useAppStore.getState();
    const returning =
      !isIntentionalHomeNavigationAllowed() &&
      resolveForcedSessionReturnPath(pathname, state);
    if (returning) return;

    // 自由時間は pauseClocks 内でも no-op。通知は触らない。
    state.pauseClocksOffTimerScreen();
  }, [pathname]);
}
