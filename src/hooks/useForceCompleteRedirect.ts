"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { recordFinishedRouteIfNeeded } from "@/lib/dailyRecord";
import { isOpenEndedPlan } from "@/lib/openEndedPlan";
import { isV4StudyingPlan } from "@/lib/v4Session";
import { isRouteFinished } from "@/lib/routeComplete";
import { useAppStore } from "@/store/useAppStore";

/** ルート完了時に日次記録を残して /complete へ遷移 */
export function useForceCompleteRedirect() {
  const router = useAppRouter();
  const pathname = usePathname();
  const plan = useAppStore((s) => s.plan);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const routeExtensionSession = useAppStore((s) => s.routeExtensionSession);
  const redirected = useRef(false);

  useEffect(() => {
    // 完了フロー中（/complete または記録用の宇宙記録ページ）は奪わない
    if (
      pathname === "/complete" ||
      pathname.startsWith("/records/voyage")
    ) {
      redirected.current = true;
      return;
    }

    if (!plan) {
      redirected.current = false;
      return;
    }
    if (isOpenEndedPlan(plan)) {
      redirected.current = false;
      return;
    }
    if (isV4StudyingPlan(plan)) {
      redirected.current = false;
      return;
    }
    if (routeExtensionSession) {
      redirected.current = false;
      return;
    }
    if (!isRouteFinished(plan)) {
      redirected.current = false;
      return;
    }
    if (redirected.current) return;
    redirected.current = true;

    recordFinishedRouteIfNeeded();
    router.replace("/complete");
  }, [plan, currentBlock, routeExtensionSession, router, pathname]);
}
