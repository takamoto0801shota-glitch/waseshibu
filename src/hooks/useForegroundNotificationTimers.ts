"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isPageVisible, usePageVisibility } from "@/hooks/usePageVisibility";
import { isGuestModeActive } from "@/lib/guestMode";
import { LADDER_LATE_JOIN_MS } from "@/lib/notifications/leadWarningTiming";
import { listSchedulableBreakLadderFires } from "@/lib/notifications/breakStartLadderPlan";
import { listSchedulableStudyStartLadderFires } from "@/lib/notifications/studyStartLadderPlan";

type MilestoneKey =
  | "five_minutes"
  | "three_minutes"
  | "thirty_seconds"
  | "end";

export interface ForegroundNotificationTimersOptions {
  /** タイマー終了／予約開始時刻（Unix ms）。null で無効 */
  endsAt: number | null;
  /** タイマー実行中か（停止・プレビュー時は false） */
  enabled: boolean;
  /** セッション切替時に発火済み状態をリセット */
  sessionKey?: string;
  /**
   * 休憩 <7分のとき true（お迎え FG のみ）。
   * 5分枠文言→T−3:30 / 3分枠文言→T−2:00。
   */
  shortFreeTimeLadder?: boolean;
  /** 勉強中休憩 FG。3分枠なし・5分枠は常に T−3:30 */
  breakLadderPlan?: boolean;
  onFiveMinutes?: () => void;
  onThreeMinutes?: () => void;
  onThirtySeconds?: () => void;
  onEnd?: () => void;
}

/**
 * フォアグラウンド専用の通知タイマー（サーバー Push 欠報の補助）。
 *
 * trusted Push（生存確認済み）のときだけ撃たない（本命+backup はサーバーのみ＝最大2通）。
 * 権限だけ／未購読／未許可／信頼切れ（ゾンビ購読）のときは本命を1通出す（backup なし）。
 */
export function useForegroundNotificationTimers(
  options: ForegroundNotificationTimersOptions
): void {
  const {
    endsAt,
    enabled,
    sessionKey,
    shortFreeTimeLadder = false,
    breakLadderPlan = false,
    onFiveMinutes,
    onThreeMinutes,
    onThirtySeconds,
    onEnd,
  } = options;

  const visibility = usePageVisibility();
  const visible = isPageVisible(visibility);
  /** null=未判定。判定前に FG を撃つと Push と二重になる */
  const [pushHandlesLadder, setPushHandlesLadder] = useState<boolean | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    if (isGuestModeActive()) {
      setPushHandlesLadder(false);
      return;
    }
    void (async () => {
      if (typeof Notification === "undefined") {
        if (!cancelled) setPushHandlesLadder(false);
        return;
      }
      if (Notification.permission !== "granted") {
        if (!cancelled) setPushHandlesLadder(false);
        return;
      }
      // 最近 alive 検証された trusted 購読があるときだけ FG を黙る。
      // 購読オブジェクトだけでは黙らない（ゾンビ＋TTL での二重欠報を防ぐ）。
      const { shouldMuteForegroundLadder } = await import("@/lib/push/client");
      const mute = await shouldMuteForegroundLadder();
      if (!cancelled) setPushHandlesLadder(mute);
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, enabled]);

  const firedRef = useRef<Set<MilestoneKey>>(new Set());
  const timeoutsRef = useRef<number[]>([]);
  const sessionKeyRef = useRef(sessionKey);

  const onFiveMinutesRef = useRef(onFiveMinutes);
  const onThreeMinutesRef = useRef(onThreeMinutes);
  const onThirtySecondsRef = useRef(onThirtySeconds);
  const onEndRef = useRef(onEnd);

  onFiveMinutesRef.current = onFiveMinutes;
  onThreeMinutesRef.current = onThreeMinutes;
  onThirtySecondsRef.current = onThirtySeconds;
  onEndRef.current = onEnd;

  const clearScheduledTimeouts = useCallback(() => {
    for (const id of timeoutsRef.current) {
      window.clearTimeout(id);
    }
    timeoutsRef.current = [];
  }, []);

  const scheduleMilestones = useCallback(() => {
    clearScheduledTimeouts();

    // Push が本命+backup を担当するときは FG を出さない（3通目を防ぐ）
    // 未判定中も撃たない（初期 false で先に撃つ二重を防ぐ）
    if (
      !enabled ||
      !endsAt ||
      !visible ||
      pushHandlesLadder !== false
    ) {
      return;
    }

    const now = Date.now();
    // Push と同じ単一計画から本命時刻だけ取る（時刻ズレ禁止）
    const planned = breakLadderPlan
      ? listSchedulableBreakLadderFires(endsAt, { now })
      : listSchedulableStudyStartLadderFires(endsAt, {
          shortFreeTime: shortFreeTimeLadder,
          now,
        });
    const primaryAt = (slot: string) =>
      planned.find((p) => p.slot === slot)?.fires.primary ?? null;

    const milestones: Array<{
      key: MilestoneKey;
      at: number | null;
      fire: (() => void) | undefined;
    }> = [
      {
        key: "five_minutes",
        at: primaryAt("5min"),
        fire: onFiveMinutesRef.current,
      },
      {
        key: "three_minutes",
        at: primaryAt("3min"),
        fire: onThreeMinutesRef.current,
      },
      {
        key: "thirty_seconds",
        at: primaryAt("30s"),
        fire: onThirtySecondsRef.current,
      },
      {
        key: "end",
        at: primaryAt("start"),
        fire: onEndRef.current,
      },
    ];

    // 計画どおり: 未来は定時 setTimeout。past は plan が載せた1段だけ（まとめ追いつきなし）
    for (const milestone of milestones) {
      if (!milestone.fire || milestone.at == null) continue;
      if (firedRef.current.has(milestone.key)) continue;

      if (now >= milestone.at) {
        if (now - milestone.at <= LADDER_LATE_JOIN_MS) {
          firedRef.current.add(milestone.key);
          milestone.fire?.();
        } else {
          firedRef.current.add(milestone.key);
        }
        continue;
      }

      const delay = milestone.at - now;
      const id = window.setTimeout(() => {
        if (firedRef.current.has(milestone.key)) return;
        firedRef.current.add(milestone.key);
        milestone.fire?.();
      }, delay);
      timeoutsRef.current.push(id);
    }
  }, [
    clearScheduledTimeouts,
    enabled,
    endsAt,
    pushHandlesLadder,
    shortFreeTimeLadder,
    breakLadderPlan,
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
