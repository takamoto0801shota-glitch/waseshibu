"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { recoverRestFirstFreeTimeAwaitingIfNeeded } from "@/lib/restFirstRecovery";
import { useAppStore } from "@/store/useAppStore";

/**
 * 先に休むルートの自動遷移。
 * /home から /study へ飛ばさない（休憩選択と競合するため）。
 * /session に誤って残ったときだけ /study へ誘導する。
 */
export function useRestFirstStudyRedirect() {
  const router = useAppRouter();
  const pathname = usePathname();
  const restFirstPath = useAppStore((s) => s.restFirstPath);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const isStudying = useAppStore((s) => s.isStudying);
  const restFirstSpecialFreeTimeOnly = useAppStore(
    (s) => s.restFirstSpecialFreeTimeOnly
  );
  const freeTimeAwaitingContinue = useAppStore((s) => s.freeTimeAwaitingContinue);
  const pendingStudySetup = useAppStore((s) => s.plan?.pendingStudySetup);

  useEffect(() => {
    if (pathname !== "/session") return;
    const live = useAppStore.getState();
    if (!(live.isStudying && live.studyingStartedAt != null)) {
      recoverRestFirstFreeTimeAwaitingIfNeeded();
    }
    if (useAppStore.getState().freeTimeAwaitingContinue) return;
    if (
      restFirstPath &&
      !currentBlock &&
      !isStudying &&
      !restFirstSpecialFreeTimeOnly &&
      pendingStudySetup
    ) {
      router.replace("/study");
    }
  }, [
    restFirstPath,
    currentBlock,
    isStudying,
    restFirstSpecialFreeTimeOnly,
    freeTimeAwaitingContinue,
    pendingStudySetup,
    pathname,
    router,
  ]);
}
