"use client";

import { useEffect } from "react";
import { useAuth } from "@/components/AuthProvider";
import { isGuestModeActive } from "@/lib/guestMode";
import { useActiveSessionRouteGuard } from "@/hooks/useActiveSessionRouteGuard";
import { useAutoAdvanceSession } from "@/hooks/useAutoAdvanceSession";
import { usePauseClocksOffTimerScreen } from "@/hooks/usePauseClocksOffTimerScreen";
import { useRestFirstStudyRedirect } from "@/hooks/useRestFirstStudyRedirect";
import { useSessionTimerSync } from "@/hooks/useSessionTimerSync";
import { useTimer } from "@/hooks/useTimer";
import { isSessionTimerDisplayPath } from "@/lib/activeSessionPath";
import {
  attemptSessionRestore,
  bootstrapSessionFromLocalStorage,
  tryBootstrapActiveSession,
} from "@/lib/sessionBootstrap";
import { isIntentionalHomeNavigationAllowed } from "@/lib/homeNavigation";
import { recoverRestFirstFreeTimeAwaitingIfNeeded } from "@/lib/restFirstRecovery";
import { useAppStore } from "@/store/useAppStore";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";

function pathAndSearchFromUrl(raw: string): string | null {
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** セッション復元とタイマー同期。カウントはタイマー表示画面上のみ進める */
export function SessionTimerHost() {
  const { user } = useAuth();
  const pathname = usePathname();
  const router = useAppRouter();

  useActiveSessionRouteGuard();
  usePauseClocksOffTimerScreen();
  useSessionTimerSync();
  useTimer();
  useAutoAdvanceSession();
  useRestFirstStudyRedirect();

  useEffect(() => {
    if (isGuestModeActive()) return;
    if (!user?.uid) return;

    const restore = () => {
      bootstrapSessionFromLocalStorage(user.uid);
      tryBootstrapActiveSession(user.uid);
      attemptSessionRestore(user.uid);
      if (isSessionTimerDisplayPath(pathname ?? "")) {
        useAppStore.getState().syncTimerFromWallClock();
      }
      // ドック戻り中は名残の完了待ちを復活させない
      // 稼働中の勉強があるときも休憩完了待ちを復元しない
      const live = useAppStore.getState();
      if (
        !isIntentionalHomeNavigationAllowed() &&
        !(live.isStudying && live.studyingStartedAt != null)
      ) {
        // フラグ欠損の完了待ちを先に直し、ルートガードが /break へ戻せるようにする
        recoverRestFirstFreeTimeAwaitingIfNeeded();
      }
    };

    restore();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        restore();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", restore);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("focus", restore);
    };
  }, [user?.uid, pathname]);

  // SW が navigate できない端末向け: 通知タップで postMessage → ルート復帰
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type !== "ASTROFOCUS_NOTIFICATION_NAV") return;
      if (typeof data.url !== "string") return;
      const target = pathAndSearchFromUrl(data.url);
      if (!target) return;

      if (
        target.startsWith("/session") ||
        target.startsWith("/complete") ||
        target.startsWith("/menu") ||
        target.startsWith("/study") ||
        target.startsWith("/records/voyage")
      ) {
        router.replace("/home");
        return;
      }

      if (target.startsWith("/break")) {
        const live = useAppStore.getState();
        if (live.isStudying && live.studyingStartedAt != null) {
          router.replace("/home");
          return;
        }
        recoverRestFirstFreeTimeAwaitingIfNeeded({
          force: target.includes("extend=1"),
        });
      }
      router.replace(target);
    };

    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [router]);

  return null;
}
