"use client";

import { useEffect } from "react";
import { useFreeTimeNotificationSync } from "@/hooks/useFreeTimeNotificationSync";
import { useStudyPickupNotificationSync } from "@/hooks/useStudyPickupNotificationSync";
import { useStudyEndPushSync } from "@/hooks/useStudyEndPushSync";
import { useCrisisNotificationFallback } from "@/hooks/useCrisisNotificationFallback";
import { useStudyAbandonPickupSync } from "@/hooks/useStudyAbandonPickupSync";
import { useStudyWakeLock } from "@/hooks/useStudyWakeLock";
import {
  purgeLegacyLocalSchedulesOnce,
  registerNotifications,
  resyncDesiredPushNotifications,
} from "@/lib/notifications/notificationService";
import {
  beginResync,
  createResyncRequestGate,
  finishResync,
  requestResync,
} from "@/lib/notifications/resyncRequestGate";
import {
  ensurePushSubscription,
  recoverPushDeliveryOnForeground,
} from "@/lib/push/client";

/** 通知 Service Worker 登録 + 自由時間/勉強終了の Push 同期 */
export function NotificationHost() {
  useEffect(() => {
    void (async () => {
      await registerNotifications();
      await purgeLegacyLocalSchedulesOnce();
      // 予約時の載せ込みを速くするため、権限ありなら購読を先に張る
      if (
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        try {
          await ensurePushSubscription();
        } catch {
          /* ignore */
        }
      }
    })();
  }, []);

  // フォアグラウンド復帰で購読を張り直し、未完了の desired を再同期
  // pageshow + visibilitychange の二重発火で sync を自己中断させない
  // M6: running 中の要求は pending に保持し、完了後に再実行（取りこぼし防止）
  useEffect(() => {
    let timer: number | null = null;
    const gate = createResyncRequestGate();

    const runResync = async (forceRefresh: boolean) => {
      beginResync(gate);
      try {
        if (
          typeof Notification !== "undefined" &&
          Notification.permission === "granted"
        ) {
          await recoverPushDeliveryOnForeground(
            forceRefresh ? { forceRefresh: true } : undefined
          );
        }
        await resyncDesiredPushNotifications();
      } catch {
        /* ignore */
      } finally {
        const next = finishResync(gate, forceRefresh);
        // restart のみ自動追従。defer-pending は次の外部 enqueue まで待つ（M6）
        if (next.action === "restart") {
          void runResync(next.forceRefresh);
        }
      }
    };

    const enqueueResync = (forceRefresh = false) => {
      const decision = requestResync(gate, forceRefresh);
      if (decision.action === "start") {
        void runResync(decision.forceRefresh);
      }
    };

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        enqueueResync(false);
      }, 400);
    };
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if ((data as { type?: string }).type !== "ASTROFOCUS_PUSH_SHOW_FAILED") {
        return;
      }
      enqueueResync(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }
    return () => {
      if (timer != null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      }
    };
  }, []);

  useFreeTimeNotificationSync();
  useStudyEndPushSync();
  useStudyPickupNotificationSync();
  useCrisisNotificationFallback();
  useStudyWakeLock();
  useStudyAbandonPickupSync();

  return null;
}
