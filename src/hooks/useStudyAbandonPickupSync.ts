"use client";

import { useEffect, useRef } from "react";
import { usePageVisibility } from "@/hooks/usePageVisibility";
import { evaluateStudyAbandonPickup } from "@/lib/notifications/studyAbandonPickupGate";
import { resolveScreenPowerOn } from "@/lib/notifications/screenPowerOn";
import { scheduleStudyAbandonPickupPush } from "@/lib/notifications/studyAbandonPickupPush";
import { isWebPushSupported } from "@/lib/push/client";
import { useAppStore } from "@/store/useAppStore";

const TICK_MS = 5_000;

function debugLog(payload: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "production") return;
  console.debug("[study-abandon]", payload);
}

function readNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

async function hasPushSubscription(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  if (Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    return !!sub;
  } catch {
    return false;
  }
}

/**
 * 勉強中に hidden が続き、かつ screenPowerOn===true と断言できるときだけ
 * お迎え Push を1回予約する。
 *
 * 現状 resolveScreenPowerOn() は常に null（判定不能）のため、
 * 本番では通知は送られない（仕様どおり安全側）。
 */
export function useStudyAbandonPickupSync(): void {
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const studyTimerEnded = useAppStore((s) => s.studyTimerEnded);
  const isRunning = useAppStore((s) => s.isRunning);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const visibility = usePageVisibility();

  const studyRunning =
    (isStudying && studyingStartedAt != null && !studyTimerEnded) ||
    (isRunning && currentBlock?.type === "study");

  const hiddenStartedAtRef = useRef<number | null>(null);
  const notifiedPeriodKeyRef = useRef<string | null>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (!studyRunning || visibility !== "hidden") {
      if (visibility === "visible" || !studyRunning) {
        hiddenStartedAtRef.current = null;
        notifiedPeriodKeyRef.current = null;
      }
      debugLog({
        studyRunning,
        visibility,
        event: "reset-or-idle",
        screenPowerOn: resolveScreenPowerOn().screenPowerOn,
      });
      return;
    }

    if (hiddenStartedAtRef.current == null) {
      hiddenStartedAtRef.current = Date.now();
    }

    const periodKey = String(hiddenStartedAtRef.current);

    const tick = async () => {
      if (sendingRef.current) return;

      const power = resolveScreenPowerOn();
      const hiddenElapsedMs =
        hiddenStartedAtRef.current == null
          ? 0
          : Date.now() - hiddenStartedAtRef.current;
      const already =
        notifiedPeriodKeyRef.current === periodKey;
      const permission = readNotificationPermission();
      const subscribed = await hasPushSubscription();

      const decision = evaluateStudyAbandonPickup({
        studyRunning: true,
        visibility: "hidden",
        screenPowerOn: power.screenPowerOn,
        hiddenElapsedMs,
        alreadyNotifiedThisHiddenPeriod: already,
        notificationPermission: permission,
        hasPushSubscription: subscribed,
      });

      debugLog({
        studyRunning: true,
        visibility: "hidden",
        screenPowerOn: power.screenPowerOn,
        screenPowerBasis: power.basis,
        hiddenStartedAt: hiddenStartedAtRef.current,
        hiddenElapsedMs,
        decision: decision.action,
        reason: decision.reason,
      });

      if (decision.action !== "notify") return;

      sendingRef.current = true;
      try {
        const ok = await scheduleStudyAbandonPickupPush({
          fireAt: Date.now() + 1_000,
          periodKey,
          returnUrl: "/session",
        });
        if (ok) {
          notifiedPeriodKeyRef.current = periodKey;
          debugLog({ event: "scheduled", periodKey });
        } else {
          debugLog({ event: "schedule-failed", periodKey });
        }
      } finally {
        sendingRef.current = false;
      }
    };

    void tick();
    const id = window.setInterval(() => {
      void tick();
    }, TICK_MS);

    return () => {
      window.clearInterval(id);
    };
  }, [studyRunning, visibility]);
}
