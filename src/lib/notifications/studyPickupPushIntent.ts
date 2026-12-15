import {
  hasFutureStudyPickupBooking,
  isReservationPast,
  reservationFireAtMs,
  type StudyPickupReservation,
} from "@/lib/studyPickup";
import type { ScheduleBlock } from "@/lib/types";

export type StudyPickupPushIntent =
  | { action: "cancel-all"; reason: string }
  | {
      action: "schedule-ladder";
      fireAt: number;
      returnUrl: string;
      reason: string;
    }
  | {
      action: "crisis-only";
      fireAt: number;
      returnUrl: string;
      reason: string;
    }
  | { action: "cancel-crisis-only"; reason: string }
  | { action: "noop"; reason: string };

export type StudyPickupPushState = {
  studyPickup: StudyPickupReservation | null | undefined;
  studyPickupAwaitingContinue?: boolean;
  isStudying?: boolean;
  studyingStartedAt?: number | null;
  currentBlock?: ScheduleBlock | null;
};

/**
 * お迎え Push の単一真実源。
 * ストア状態だけから「何をすべきか」を決める（副作用なし）。
 *
 * 不変条件:
 * - 未来予約がある限り cancel-all にしない（欠報の主因を構造的に禁止）
 * - 未来予約中は awaiting 印が残っていても ladder を守る
 */
export function resolveStudyPickupPushIntent(
  state: StudyPickupPushState,
  options?: { forceCancel?: boolean; returnUrl?: string },
  now = Date.now()
): StudyPickupPushIntent {
  const returnUrl = options?.returnUrl ?? "/pickup-complete";

  if (options?.forceCancel) {
    return { action: "cancel-all", reason: "force-cancel" };
  }

  const activelyStudying =
    !!state.isStudying &&
    state.currentBlock == null &&
    state.studyingStartedAt != null;
  if (activelyStudying) {
    return { action: "cancel-all", reason: "actively-studying" };
  }

  const pickup = state.studyPickup ?? null;
  const awaiting = !!state.studyPickupAwaitingContinue;

  // 未来予約は最優先。awaiting 印の取りこぼしで ladder を殺さない
  if (hasFutureStudyPickupBooking(pickup, awaiting, now)) {
    const fireAt = reservationFireAtMs(pickup!);
    return {
      action: "schedule-ladder",
      fireAt,
      returnUrl,
      reason: "future-booking",
    };
  }

  if (!pickup && !awaiting) {
    return { action: "cancel-all", reason: "no-booking" };
  }

  // 期限切れ／完了待ち — 危機・延長推奨は張らない（方針転換）
  if (pickup && (isReservationPast(pickup, now) || awaiting)) {
    if (state.currentBlock != null) {
      return { action: "cancel-crisis-only", reason: "extend-timer-active" };
    }
    return {
      action: "cancel-crisis-only",
      reason: "awaiting-continue-no-crisis",
    };
  }

  if (awaiting && !pickup) {
    return { action: "cancel-all", reason: "awaiting-without-reservation" };
  }

  return { action: "noop", reason: "no-op" };
}
