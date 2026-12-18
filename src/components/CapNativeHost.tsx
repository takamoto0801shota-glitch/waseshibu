"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import {
  CAP_LOCAL_NOTIFY_READY_EVENT,
  capacitorNotificationProvider,
  getCapacitorLocalPermission,
} from "@/lib/notifications/capacitorNotificationProvider";
import { setNotificationProvider } from "@/lib/notifications/notificationService";

/**
 * Capacitor ネイティブ起動時のみ:
 * - 通知 provider をローカル通知実装へ差し替え（Web Push 経路自体は変更しない）
 * - 権限拒否時は落とさず、画面下に静かな案内のみ
 */
export function CapNativeHost() {
  const { t } = useTranslation();
  const [showDeniedHint, setShowDeniedHint] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor.isNativePlatform()) return;

        setNotificationProvider(capacitorNotificationProvider);
        await capacitorNotificationProvider.register();
        const permission =
          await capacitorNotificationProvider.requestPermissionIfNeeded();
        const latest =
          permission === "granted" || permission === "denied"
            ? permission
            : await getCapacitorLocalPermission();
        if (!cancelled) {
          // StudyingView が差し替え前に sync して 0 件になっても、ここで再 sync できる
          window.dispatchEvent(new Event(CAP_LOCAL_NOTIFY_READY_EVENT));
        }
        if (!cancelled && latest === "denied") {
          setShowDeniedHint(true);
        }
      } catch {
        // ネイティブ初期化失敗でも Web を落とさない
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!showDeniedHint) return null;

  return (
    <p
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto max-w-md px-4 text-center text-[0.7rem] font-medium leading-snug text-muted/80"
    >
      {t("native.localNotifyDenied")}
    </p>
  );
}
