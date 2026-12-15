"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  attemptSessionRestore,
  bootstrapSessionFromLocalStorage,
  hasRestorableLocalSession,
} from "@/lib/sessionBootstrap";
import { getCachedAuthUid } from "@/lib/onboardingGate";
import { useAppStore } from "@/store/useAppStore";

function hasActiveSessionState(): boolean {
  const s = useAppStore.getState();
  return !!(
    s.plan ||
    s.currentBlock ||
    s.isStudying ||
    s.freeTimeAwaitingContinue ||
    (s.restFirstPath &&
      (s.restFirstExtensionActive || s.restFirstSpecialFreeTimeOnly))
  );
}

/**
 * セッション画面用。plan がなくても currentBlock / isStudying があれば維持する。
 */
export function useRequireSession(): {
  ready: boolean;
  recovering: boolean;
} {
  const { user, loading, dataReady } = useAuth();
  const plan = useAppStore((s) => s.plan);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const isStudying = useAppStore((s) => s.isStudying);
  const freeTimeAwaitingContinue = useAppStore((s) => s.freeTimeAwaitingContinue);
  const restFirstPath = useAppStore((s) => s.restFirstPath);
  const restFirstExtensionActive = useAppStore((s) => s.restFirstExtensionActive);
  const restFirstSpecialFreeTimeOnly = useAppStore(
    (s) => s.restFirstSpecialFreeTimeOnly
  );

  const sessionActive =
    !!plan ||
    !!currentBlock ||
    isStudying ||
    freeTimeAwaitingContinue ||
    (restFirstPath && (restFirstExtensionActive || restFirstSpecialFreeTimeOnly));

  const [ready, setReady] = useState(() => {
    if (hasActiveSessionState()) return true;
    const cachedUid = getCachedAuthUid();
    if (cachedUid) bootstrapSessionFromLocalStorage(cachedUid);
    return hasActiveSessionState();
  });
  const [recovering, setRecovering] = useState(
    () => !ready && hasRestorableLocalSession(getCachedAuthUid())
  );

  useEffect(() => {
    if (sessionActive) {
      setReady(true);
      setRecovering(false);
      return;
    }

    if (loading) return;

    const uid = user?.uid;
    if (!uid) {
      setReady(false);
      setRecovering(false);
      return;
    }

    const canRestoreFromDisk = hasRestorableLocalSession(uid);

    if (!dataReady) {
      setRecovering(canRestoreFromDisk);
      return;
    }

    if (attemptSessionRestore(uid)) {
      setReady(true);
      setRecovering(false);
      return;
    }

    if (!canRestoreFromDisk) {
      setReady(false);
      setRecovering(false);
      return;
    }

    setReady(false);
    setRecovering(true);

    let attempts = 0;
    const maxAttempts = 24;
    const id = window.setInterval(() => {
      attempts += 1;
      if (attemptSessionRestore(uid)) {
        setReady(true);
        setRecovering(false);
        window.clearInterval(id);
        return;
      }
      if (hasActiveSessionState()) {
        setReady(true);
        setRecovering(false);
        window.clearInterval(id);
        return;
      }
      if (attempts >= maxAttempts) {
        setReady(false);
        setRecovering(false);
        window.clearInterval(id);
      }
    }, 500);

    return () => window.clearInterval(id);
  }, [
    sessionActive,
    user,
    loading,
    dataReady,
    plan,
    currentBlock,
    isStudying,
    freeTimeAwaitingContinue,
    restFirstPath,
    restFirstExtensionActive,
    restFirstSpecialFreeTimeOnly,
  ]);

  return {
    ready: ready && sessionActive,
    recovering:
      recovering && !sessionActive && hasRestorableLocalSession(user?.uid),
  };
}
