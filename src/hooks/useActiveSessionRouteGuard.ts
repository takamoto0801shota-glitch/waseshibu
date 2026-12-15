"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { resolveForcedSessionReturnPath } from "@/lib/activeSessionPath";
import { isIntentionalHomeNavigationAllowed } from "@/lib/homeNavigation";
import { recoverRestFirstFreeTimeAwaitingIfNeeded } from "@/lib/restFirstRecovery";
import { useAppStore } from "@/store/useAppStore";

/**
 * 進行中の勉強・休憩があるのにホーム等へ落ちたとき、タイマー画面へ戻す。
 * （PWA の start_url=/home や復帰時にセッションを途切れさせない）
 * 左上「ホーム」などユーザーが明示的に戻った場合は抑制する。
 */
export function useActiveSessionRouteGuard(): void {
  const pathname = usePathname();
  const router = useAppRouter();
  const currentBlock = useAppStore((s) => s.currentBlock);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const timerEndsAt = useAppStore((s) => s.timerEndsAt);
  const isRunning = useAppStore((s) => s.isRunning);
  const remainingSeconds = useAppStore((s) => s.remainingSeconds);
  const freeTimeAwaitingContinue = useAppStore((s) => s.freeTimeAwaitingContinue);
  const freeTimeContinueMode = useAppStore((s) => s.freeTimeContinueMode);
  const restFirstPath = useAppStore((s) => s.restFirstPath);
  const restFirstSpecialFreeTimeOnly = useAppStore(
    (s) => s.restFirstSpecialFreeTimeOnly
  );
  const restFirstExtensionActive = useAppStore((s) => s.restFirstExtensionActive);
  const studyPickupAwaitingContinue = useAppStore(
    (s) => s.studyPickupAwaitingContinue
  );

  useEffect(() => {
    if (!pathname) return;
    // ドック／ホーム明示戻り中は名残の完了待ちを復活させない
    if (isIntentionalHomeNavigationAllowed()) return;
    const live = useAppStore.getState();
    // 稼働中の勉強があるときは休憩完了待ちを復元しない
    if (!(live.isStudying && live.studyingStartedAt != null)) {
      recoverRestFirstFreeTimeAwaitingIfNeeded();
    }
    const state = useAppStore.getState();
    const target = resolveForcedSessionReturnPath(pathname, {
      currentBlock: state.currentBlock,
      isStudying: state.isStudying,
      studyingStartedAt: state.studyingStartedAt,
      timerEndsAt: state.timerEndsAt,
      isRunning: state.isRunning,
      remainingSeconds: state.remainingSeconds,
      freeTimeAwaitingContinue: state.freeTimeAwaitingContinue,
      freeTimeContinueMode: state.freeTimeContinueMode,
      restFirstPath: state.restFirstPath,
      restFirstSpecialFreeTimeOnly: state.restFirstSpecialFreeTimeOnly,
      restFirstExtensionActive: state.restFirstExtensionActive,
      studyPickupAwaitingContinue: state.studyPickupAwaitingContinue,
    });
    if (!target) return;
    router.replace(target);
  }, [
    pathname,
    router,
    currentBlock,
    isStudying,
    studyingStartedAt,
    timerEndsAt,
    isRunning,
    remainingSeconds,
    freeTimeAwaitingContinue,
    freeTimeContinueMode,
    restFirstPath,
    restFirstSpecialFreeTimeOnly,
    restFirstExtensionActive,
    studyPickupAwaitingContinue,
  ]);
}
