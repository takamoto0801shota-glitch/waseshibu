/**
 * Web Push 送信ポリシー（ラダー通数を守る）。
 *
 * 不変条件:
 * - どれか1購読に届けば sent（成功端末への再送はしない）
 * - 購読は新しい順。成功したら打ち切り
 * - gone は捨てて次へ
 * - retryable 失敗は次の購読を試す（最新だけ失敗→欠報を防ぐ）。成功後は送らないので重複しない
 * - 同一ユーザーは通知同士を最低 NOTIFICATION_MIN_GAP_MS 空ける（期限遅れの同時撃ち防止）
 * - 初回失敗／期限切れ直前は同 tick で直ちに再送（欠報の poll 待ちを潰す）
 */

import {
  NOTIFICATION_MIN_GAP_MS,
  resolveDeferredFireAtForMinGap,
} from "@/lib/notifications/leadWarningTiming";

export type PushSubSendResult = "ok" | "gone" | "retryable";

export type PushSubSendPlan =
  | { action: "mark-sent" }
  | { action: "retry-pending" }
  | { action: "mark-failed" };

export type PushMinGapPlan =
  | { action: "send-now" }
  | { action: "defer"; fireAtMs: number };

/** 初回失敗後の同 tick 即再送回数（poll を待たない） */
export const DISPATCH_MISS_RECOVERY_ATTEMPTS = 2;
/** 期限切れ直前の最後の一発 */
export const DISPATCH_MISS_LAST_CHANCE_ATTEMPTS = 1;
/** 即再送の間隔 */
export const DISPATCH_MISS_RECOVERY_GAP_MS = 150;

/**
 * 1 job 分の送信結果から DB 更新方針を決める。
 */
export function resolvePushJobCompletion(
  anyOk: boolean,
  isExpired: boolean
): PushSubSendPlan {
  if (anyOk) return { action: "mark-sent" };
  if (isExpired) return { action: "mark-failed" };
  return { action: "retry-pending" };
}

/**
 * 初回送信が失敗したとき、同 tick で何回すぐに叩き直すか。
 * - 成功済み → 0
 * - まだ窓内 → 即再送（異変＝送れてない → 直ちに送信）
 * - 期限切れ直前 → last-chance 1回だけ
 */
export function resolveMissRecoveryAttempts(
  anyOk: boolean,
  isExpired: boolean
): number {
  if (anyOk) return 0;
  if (isExpired) return DISPATCH_MISS_LAST_CHANCE_ATTEMPTS;
  return DISPATCH_MISS_RECOVERY_ATTEMPTS;
}

/**
 * 同一ユーザーへの最短間隔。直前送信から未達なら fire_at を後ろへずらす。
 */
export function resolvePushMinGapPlan(
  lastSentAtMs: number | null | undefined,
  nowMs = Date.now(),
  minGapMs = NOTIFICATION_MIN_GAP_MS
): PushMinGapPlan {
  const deferred = resolveDeferredFireAtForMinGap(
    lastSentAtMs,
    nowMs,
    minGapMs
  );
  if (deferred == null) return { action: "send-now" };
  return { action: "defer", fireAtMs: deferred };
}

/**
 * 購読ループの制御。
 * @returns true ならこれ以上の購読へ送らない
 */
export function shouldStopAfterPushSubResult(
  result: PushSubSendResult
): boolean {
  // ok だけ打ち切り。gone / retryable は次へ（欠報より重複を後で抑える）
  return result === "ok";
}

export type DispatchWakePlan = {
  wakeNow: boolean;
  nextDueAtMs: number | null;
};

/**
 * M11: poller / cron follow-up の次回起床。
 * - dueTruncated / retried → 即時 wake
 * - deferred のみ → 即時 wake せず、最も早い defer 解除を nextDue に反映
 * - 既存 nextDueAt を now で不用意に上書きしない
 */
export function resolveDispatchWakePlan(input: {
  nowMs: number;
  nextDueAtMs: number | null;
  retried: number;
  dueTruncated: boolean;
  /** この tick で defer した行の最も早い fire_at */
  earliestDeferredMs: number | null;
}): DispatchWakePlan {
  const wakeNow = input.retried > 0 || input.dueTruncated;
  if (wakeNow) {
    return { wakeNow: true, nextDueAtMs: input.nowMs };
  }

  let nextDueAtMs = input.nextDueAtMs;
  if (input.earliestDeferredMs != null && Number.isFinite(input.earliestDeferredMs)) {
    nextDueAtMs =
      nextDueAtMs == null
        ? input.earliestDeferredMs
        : Math.min(nextDueAtMs, input.earliestDeferredMs);
  }
  return { wakeNow: false, nextDueAtMs };
}
