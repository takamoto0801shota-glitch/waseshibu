"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isPageVisible, usePageVisibility } from "@/hooks/usePageVisibility";
import {
  CRISIS_NO_RETURN_DELAY_MS,
  buildCrisisFollowupOffsetsMs,
  crisisStepIndexToStage,
  getStableCrisisStageMessage,
} from "@/lib/notifications/crisisMessages";
import {
  LADDER_LATE_JOIN_MS,
  resolveLadderStepFires,
} from "@/lib/notifications/leadWarningTiming";
import { isCrisisNoReturnWipeActive } from "@/lib/notifications/notificationService";
import { buildStudyPickupCrisisMessage } from "@/lib/notifications/studyPickupMessages";
import { showCrisisOsNotification } from "@/lib/notifications/foregroundAlerts";

type CrisisMilestoneKey = "c1" | "c2" | "c3" | "c5";

const FOLLOWUP_OFFSETS_MS = buildCrisisFollowupOffsetsMs(
  CRISIS_NO_RETURN_DELAY_MS
);

export interface ForegroundCrisisTimersOptions {
  /**
   * 基準時刻（自由時間終了 E / 予約開始 T）。
   * 危機は baseAt+3 / +6 / +9 / +15。
   */
  baseAt: number | null;
  enabled: boolean;
  /** 自由時間危機 / お迎え危機で文言を分ける */
  variant?: "free-time" | "study-pickup";
  returnUrl?: string;
  sessionKey?: string;
}

/**
 * 危機のフォアグラウンド欠報フォールバック。
 * trusted Push（生存確認済み）のときだけ黙る（本命+backup はサーバーのみ＝最大2通／段）。
 * 権限だけ／未購読／ゾンビ購読のときは FG で本命を出す。
 */
export function useForegroundCrisisTimers(
  options: ForegroundCrisisTimersOptions
): void {
  const {
    baseAt,
    enabled,
    variant = "free-time",
    returnUrl = "/session",
    sessionKey,
  } = options;

  const visibility = usePageVisibility();
  const visible = isPageVisible(visibility);
  /** null=未判定。判定前に撃つと Push と二重になる */
  const [pushHandlesCrisis, setPushHandlesCrisis] = useState<boolean | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (typeof Notification === "undefined") {
        if (!cancelled) setPushHandlesCrisis(false);
        return;
      }
      if (Notification.permission !== "granted") {
        if (!cancelled) setPushHandlesCrisis(false);
        return;
      }
      const { shouldMuteForegroundLadder } = await import("@/lib/push/client");
      const mute = await shouldMuteForegroundLadder();
      if (!cancelled) setPushHandlesCrisis(mute);
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, enabled]);

  const firedRef = useRef<Set<CrisisMilestoneKey>>(new Set());
  const timeoutsRef = useRef<number[]>([]);
  const sessionKeyRef = useRef(sessionKey);

  const clearScheduledTimeouts = useCallback(() => {
    for (const id of timeoutsRef.current) {
      window.clearTimeout(id);
    }
    timeoutsRef.current = [];
  }, []);

  const scheduleMilestones = useCallback(() => {
    clearScheduledTimeouts();
    if (!enabled || !baseAt || !visible || pushHandlesCrisis !== false) return;

    const now = Date.now();
    // M8: 延長 wipe 中は FG 危機も出さない（サーバ掃除と矛盾する本命を避ける）
    if (isCrisisNoReturnWipeActive()) return;
    const steps: Array<{
      key: CrisisMilestoneKey;
      at: number;
      stepIndex: number;
      tag: string;
    }> = [];

    const crisisDefs: Array<{
      key: CrisisMilestoneKey;
      offsetMs: number;
      stepIndex: number;
      freeTag: string;
      pickupTag: string;
    }> = [
      {
        key: "c1",
        offsetMs: CRISIS_NO_RETURN_DELAY_MS,
        stepIndex: 0,
        freeTag: "astrofocus-crisis-no-return-1",
        pickupTag: "astrofocus-study-pickup-crisis-1",
      },
      {
        key: "c2",
        offsetMs: FOLLOWUP_OFFSETS_MS[0]!,
        stepIndex: 1,
        freeTag: "astrofocus-crisis-no-return-2",
        pickupTag: "astrofocus-study-pickup-crisis-2",
      },
      {
        key: "c3",
        offsetMs: FOLLOWUP_OFFSETS_MS[1]!,
        stepIndex: 2,
        freeTag: "astrofocus-crisis-no-return-3",
        pickupTag: "astrofocus-study-pickup-crisis-3",
      },
      {
        key: "c5",
        offsetMs: FOLLOWUP_OFFSETS_MS[2]!,
        stepIndex: 3,
        freeTag: "astrofocus-crisis-no-return-5",
        pickupTag: "astrofocus-study-pickup-crisis-5",
      },
    ];

    for (const def of crisisDefs) {
      const fires = resolveLadderStepFires(baseAt + def.offsetMs, now);
      if (fires == null) continue;
      steps.push({
        key: def.key,
        at: fires.primary,
        stepIndex: def.stepIndex,
        tag: variant === "study-pickup" ? def.pickupTag : def.freeTag,
      });
    }

    for (const step of steps) {
      if (firedRef.current.has(step.key)) continue;

      const fire = () => {
        // M8: 予約後に wipe が始まった場合も撃たない
        if (isCrisisNoReturnWipeActive()) return;
        const stage = crisisStepIndexToStage(step.stepIndex);
        const eventLock =
          variant === "study-pickup"
            ? `pickup-crisis:${baseAt}`
            : `no-return:${baseAt + CRISIS_NO_RETURN_DELAY_MS}`;
        const built =
          variant === "study-pickup"
            ? buildStudyPickupCrisisMessage(stage, eventLock)
            : getStableCrisisStageMessage(stage, eventLock);
        void showCrisisOsNotification({
          title: built.title,
          body: built.body,
          tag: step.tag,
          url: returnUrl,
        });
      };

      if (now >= step.at) {
        if (now - step.at <= LADDER_LATE_JOIN_MS) {
          firedRef.current.add(step.key);
          fire();
        } else {
          firedRef.current.add(step.key);
        }
        continue;
      }

      const delay = step.at - now;
      const id = window.setTimeout(() => {
        if (firedRef.current.has(step.key)) return;
        firedRef.current.add(step.key);
        fire();
      }, delay);
      timeoutsRef.current.push(id);
    }
  }, [
    baseAt,
    clearScheduledTimeouts,
    enabled,
    pushHandlesCrisis,
    returnUrl,
    variant,
    visible,
  ]);

  useEffect(() => {
    if (sessionKey !== sessionKeyRef.current) {
      sessionKeyRef.current = sessionKey;
      firedRef.current.clear();
    }
  }, [sessionKey]);

  useEffect(() => {
    scheduleMilestones();
    return clearScheduledTimeouts;
  }, [scheduleMilestones, clearScheduledTimeouts]);
}
