"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { isSessionTimerDisplayPath } from "@/lib/activeSessionPath";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import { shouldPersistAppData } from "@/lib/guestMode";
import { useAppStore } from "@/store/useAppStore";

/** タブ復帰時にタイマーを壁時計で同期（タイマー表示画面のみ）し、即保存 */
export function useSessionTimerSync() {
  const { user } = useAuth();
  const pathname = usePathname();
  const syncTimerFromWallClock = useAppStore((s) => s.syncTimerFromWallClock);

  useEffect(() => {
    const flush = () => {
      if (isSessionTimerDisplayPath(pathname ?? "")) {
        syncTimerFromWallClock();
      }
      const uid = user?.uid;
      if (!uid || !shouldPersistAppData()) return;
      persistSessionSnapshot(uid);
    };

    flush();
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pageshow", flush);
    window.addEventListener("focus", flush);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);

    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pageshow", flush);
      window.removeEventListener("focus", flush);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
    };
  }, [user?.uid, pathname, syncTimerFromWallClock]);
}
