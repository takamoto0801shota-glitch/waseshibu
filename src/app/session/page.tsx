"use client";

import { useEffect } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAppAccess } from "@/hooks/useAppAccess";
import { HOME_PATH, ONBOARDING_PATH } from "@/lib/onboardingGate";

/**
 * 勉強セッション画面は廃止。旧 URL はホームへ寄せる。
 * 通知の予約・配信はこの画面では触らない。
 */
export default function SessionPage() {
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
