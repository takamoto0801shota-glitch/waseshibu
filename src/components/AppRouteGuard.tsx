"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAuth } from "@/components/AuthProvider";
import {
  hasAnyLocalSetupEvidence,
  hasSetupInfo,
  ONBOARDING_PATH,
  SETUP_PUSH_PATH,
  resolvePostSetupPath,
  resolvePreSetupPath,
} from "@/lib/onboardingGate";
import { isGuestModeActive } from "@/lib/guestMode";
import { applyLocalProfileBackup } from "@/lib/sessionBootstrap";
import { recoverSetupState } from "@/lib/recoverSetup";
import { useAppStore } from "@/store/useAppStore";

const PUBLIC_PATHS = ["/login", "/auth/callback"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname.startsWith(p));
}

function isForceOnboardingReset(searchParams: URLSearchParams): boolean {
  return searchParams.get("force") === "1";
}

async function tryRecoverProfile(uid: string): Promise<boolean> {
  applyLocalProfileBackup(uid);
  if (hasSetupInfo(useAppStore.getState().profile)) {
    return true;
  }
  if (!hasAnyLocalSetupEvidence(uid)) {
    return false;
  }
  return recoverSetupState(uid);
}

/**
 * ログイン後の共通ガード（ローカルデータは即表示、リダイレクトは裏で実行）。
 */
export function AppRouteGuard({ children }: { children: React.ReactNode }) {
  const router = useAppRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, isGuest, loading, hydrateComplete } = useAuth();
  const profile = useAppStore((s) => s.profile);
  const recoverStarted = useRef(false);

  const onOnboarding = pathname.startsWith(ONBOARDING_PATH);
  const onSetupPush = pathname.startsWith(SETUP_PUSH_PATH);

  useEffect(() => {
    recoverStarted.current = false;
  }, [user?.uid]);

  useEffect(() => {
    if (isPublicPath(pathname)) return;
    if (loading || !hydrateComplete) return;

    if (isGuest || isGuestModeActive()) return;

    if (!user) {
      router.replace("/login");
      return;
    }

    const forced =
      isForceOnboardingReset(searchParams) ||
      (typeof window !== "undefined" &&
        isForceOnboardingReset(new URLSearchParams(window.location.search)));

    // 登録直後の通知案内は初期設定より前。この画面に留まれるようにする
    if (onSetupPush) {
      return;
    }

    if (onOnboarding) {
      if (forced) return;

      // まだ通知案内を見ていない新規は、オンボーディングより先に /setup-push
      const pre = resolvePreSetupPath(user.uid);
      if (pre === SETUP_PUSH_PATH && !hasSetupInfo(profile)) {
        router.replace(SETUP_PUSH_PATH);
        return;
      }

      // 設定済みのリダイレクトは onboarding ページの handleComplete /
      // マウント時 effect に任せる。ここで replace すると
      // 完了直後の setup-push 救済や Big Bang 遷移と競合して飛ばす。
      if (hasSetupInfo(profile)) return;

      applyLocalProfileBackup(user.uid);
      if (hasSetupInfo(useAppStore.getState().profile)) {
        router.replace(resolvePostSetupPath(useAppStore.getState()));
        return;
      }

      if (!hasAnyLocalSetupEvidence(user.uid)) return;

      if (recoverStarted.current) return;
      recoverStarted.current = true;

      let cancelled = false;
      void (async () => {
        const recovered = await tryRecoverProfile(user.uid);
        if (cancelled) return;
        if (recovered && hasSetupInfo(useAppStore.getState().profile)) {
          router.replace(resolvePostSetupPath(useAppStore.getState()));
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    if (hasSetupInfo(profile)) {
      return;
    }

    applyLocalProfileBackup(user.uid);
    if (hasSetupInfo(useAppStore.getState().profile)) {
      return;
    }

    const preSetup = resolvePreSetupPath(user.uid);

    if (!hasAnyLocalSetupEvidence(user.uid)) {
      router.replace(preSetup);
      return;
    }

    if (recoverStarted.current) return;
    recoverStarted.current = true;

    let cancelled = false;
    void (async () => {
      await tryRecoverProfile(user.uid);
      if (cancelled) return;
      if (!hasSetupInfo(useAppStore.getState().profile)) {
        router.replace(resolvePreSetupPath(user.uid));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    onOnboarding,
    onSetupPush,
    user,
    loading,
    hydrateComplete,
    pathname,
    profile,
    router,
    searchParams,
  ]);

  if (!isPublicPath(pathname) && !isGuest && (loading || !hydrateComplete)) {
    return <LoadingScreen />;
  }

  return <>{children}</>;
}
