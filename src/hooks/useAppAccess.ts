"use client";

import { useAuth } from "@/components/AuthProvider";
import { hasSetupInfo } from "@/lib/onboardingGate";
import { useAppStore } from "@/store/useAppStore";

/** ログイン済み or ゲストとしてアプリ本体に入れるか */
export function useAppAccess() {
  const { user, isGuest, loading, hydrateComplete } = useAuth();
  const profile = useAppStore((s) => s.profile);

  const appReady = isGuest ? !loading : hydrateComplete;
  const canUseApp =
    isGuest || (!!user && hasSetupInfo(profile));

  return { user, isGuest, loading, appReady, canUseApp };
}
