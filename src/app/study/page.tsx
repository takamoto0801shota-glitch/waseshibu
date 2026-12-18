"use client";

import { useEffect } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAppAccess } from "@/hooks/useAppAccess";
import { HOME_PATH, ONBOARDING_PATH } from "@/lib/onboardingGate";

/**
 * 計測セットアップは廃止。旧 URL はホームへ寄せる。
 */
export default function StudySetupPage() {
  const router = useAppRouter();
  const { user, isGuest, loading, appReady, canUseApp } = useAppAccess();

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
    router.replace(HOME_PATH);
  }, [loading, appReady, isGuest, user, canUseApp, router]);

  return <LoadingScreen />;
}
