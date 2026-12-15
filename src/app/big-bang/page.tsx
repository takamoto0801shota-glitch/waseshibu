"use client";

import { useEffect } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAppAccess } from "@/hooks/useAppAccess";
import { HOME_PATH, ONBOARDING_PATH } from "@/lib/onboardingGate";
import { useAppStore } from "@/store/useAppStore";

/** Big Bang 紹介は廃止。来たら即ホームへ（未設定ならオンボーディング） */
export default function BigBangPage() {
  const router = useAppRouter();
  const { user, isGuest, loading, appReady, canUseApp } = useAppAccess();
  const markBigBangSeen = useAppStore((s) => s.markBigBangSeen);

  useEffect(() => {
    if (loading || !appReady) return;
    if (!isGuest && !user) {
      router.replace("/login");
      return;
    }
    if (!canUseApp) {
      router.replace(ONBOARDING_PATH);
      return;
    }
    markBigBangSeen();
    router.replace(HOME_PATH);
  }, [
    loading,
    appReady,
    isGuest,
    user,
    canUseApp,
    markBigBangSeen,
    router,
  ]);

  return <LoadingScreen />;
}
