"use client";

import { useEffect, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useAuth } from "@/components/AuthProvider";
import {
  attemptSessionRestore,
  bootstrapSessionFromLocalStorage,
  hasRestorableLocalSession,
} from "@/lib/sessionBootstrap";
import { getCachedAuthUid } from "@/lib/onboardingGate";
import { useAppStore } from "@/store/useAppStore";

/**
 * plan が無いとき即リダイレクトせず、バックアップ復元を試してから遷移する。
 */
export function useRequirePlan(redirectTo: string): boolean {
  const router = useAppRouter();
  const { user, loading, dataReady } = useAuth();
  const plan = useAppStore((s) => s.plan);
  const [settled, setSettled] = useState(() => {
    if (useAppStore.getState().plan) return true;
    const cachedUid = getCachedAuthUid();
    if (cachedUid) bootstrapSessionFromLocalStorage(cachedUid);
    return !!useAppStore.getState().plan;
  });

  useEffect(() => {
    if (plan) {
      setSettled(true);
      return;
    }

    if (loading) return;

    const uid = user?.uid;
    if (!uid) {
      setSettled(false);
      return;
    }

    const canRestoreFromDisk = hasRestorableLocalSession(uid);

    if (!dataReady) {
      return;
    }

    if (attemptSessionRestore(uid)) {
      setSettled(true);
      return;
    }

    if (!canRestoreFromDisk) {
      setSettled(false);
      const timer = window.setTimeout(() => {
        if (!useAppStore.getState().plan) {
          router.replace(redirectTo);
        }
      }, 8000);
      return () => window.clearTimeout(timer);
    }

    setSettled(false);
    let attempts = 0;
    const maxAttempts = 40;
    const id = window.setInterval(() => {
      attempts += 1;
      if (attemptSessionRestore(uid)) {
        setSettled(true);
        window.clearInterval(id);
        return;
      }
      if (useAppStore.getState().plan) {
        setSettled(true);
        window.clearInterval(id);
        return;
      }
      if (attempts >= maxAttempts) {
        window.clearInterval(id);
        if (!useAppStore.getState().plan) {
          router.replace(redirectTo);
        }
      }
    }, 500);

    return () => window.clearInterval(id);
  }, [plan, user, loading, dataReady, router, redirectTo]);

  return settled && !!plan;
}
