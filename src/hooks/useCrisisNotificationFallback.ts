"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useForegroundCrisisTimers } from "@/hooks/useForegroundCrisisTimers";
import { CRISIS_NO_RETURN_DELAY_MS } from "@/lib/notifications/crisisMessages";
import { shouldPreserveCrisisNoReturn } from "@/lib/notifications/notificationContext";
import { getCrisisNoReturnAnchor } from "@/lib/notifications/notificationService";
import { isLiveFreeTimeTimer } from "@/lib/sessionSnapshot";
import { reservationFireAtMs } from "@/lib/studyPickup";
import { useAppStore } from "@/store/useAppStore";

/**
 * 完了待ち中の危機を、ラダー同様に
 * - サーバー Web Push（hooks 側で schedule）
 * - フォアグラウンド OS 通知フォールバック
 * の二系統で届ける。
 */
export function useCrisisNotificationFallback(): void {
  const pathname = usePathname();
  const freeTimeAwaitingContinue = useAppStore((s) => s.freeTimeAwaitingContinue);
  const studyPickupAwaitingContinue = useAppStore(
    (s) => s.studyPickupAwaitingContinue
  );
  const studyPickup = useAppStore((s) => s.studyPickup);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const timerEndsAt = useAppStore((s) => s.timerEndsAt);
  const isRunning = useAppStore((s) => s.isRunning);
  const remainingSeconds = useAppStore((s) => s.remainingSeconds);

  const liveFreeTimeTimer = isLiveFreeTimeTimer({
    currentBlock,
    timerEndsAt,
    isRunning,
    remainingSeconds,
  });

  const preserve = shouldPreserveCrisisNoReturn(
    pathname ?? "",
    freeTimeAwaitingContinue,
    studyPickupAwaitingContinue,
    liveFreeTimeTimer
  );

  const pickupActive =
    studyPickupAwaitingContinue &&
    studyPickup != null &&
    currentBlock == null;

  const freeTimeActive = preserve && !pickupActive;

  const [freeTimeAnchor, setFreeTimeAnchor] = useState<{
    baseAt: number;
    returnUrl: string;
  } | null>(null);

  useEffect(() => {
    if (!freeTimeActive) {
      setFreeTimeAnchor(null);
      return;
    }
    const refresh = () => {
      const anchor = getCrisisNoReturnAnchor();
      if (!anchor) {
        setFreeTimeAnchor(null);
        return;
      }
      setFreeTimeAnchor({
        baseAt: anchor.fireAt - CRISIS_NO_RETURN_DELAY_MS,
        returnUrl: anchor.returnUrl,
      });
    };
    refresh();
    // schedule 完了が少し遅れることがあるので短く再読込
    const id = window.setInterval(refresh, 2_000);
    return () => window.clearInterval(id);
  }, [freeTimeActive, freeTimeAwaitingContinue, studyPickupAwaitingContinue]);

  const pickupBaseAt = pickupActive
    ? reservationFireAtMs(studyPickup!)
    : null;

  useForegroundCrisisTimers({
    baseAt: freeTimeAnchor?.baseAt ?? null,
    enabled: freeTimeActive && freeTimeAnchor != null,
    variant: "free-time",
    returnUrl: freeTimeAnchor?.returnUrl ?? "/session?resume=1",
    sessionKey:
      freeTimeAnchor != null ? `ft-${freeTimeAnchor.baseAt}` : undefined,
  });

  useForegroundCrisisTimers({
    baseAt: pickupBaseAt,
    enabled: pickupActive && pickupBaseAt != null,
    variant: "study-pickup",
    returnUrl: "/pickup-complete",
    sessionKey: pickupBaseAt != null ? `pu-${pickupBaseAt}` : undefined,
  });
}
