import type { CloudAppState } from "@/lib/types";
import { wasSessionContinueRecentlyDismissed } from "@/lib/homeNavigation";
import { isStudyPickupAwaitingFlow } from "@/lib/studyPickup";
import { useAppStore } from "@/store/useAppStore";

type RecoveryLike = Pick<
  CloudAppState,
  | "currentBlock"
  | "isStudying"
  | "restFirstPath"
  | "freeTimeAwaitingContinue"
  | "freeTimeCompletedMinutes"
  | "freeTimeExtensionCount"
  | "plan"
>;

/** すでに先に休むフリータイムを消化した痕跡があるか */
export function hasRestFirstFreeTimeProgress(state: RecoveryLike): boolean {
  if ((state.freeTimeCompletedMinutes ?? 0) > 0) return true;
  if ((state.freeTimeExtensionCount ?? 0) > 0) return true;
  const plan = state.plan;
  if (!plan) return false;
  if ((plan.tensionBonusDoneMinutes ?? 0) > 0) return true;
  if (
    plan.pendingStudySetup &&
    ((plan.rewardDoneMinutes ?? 0) > 0 ||
      plan.log.some((entry) => entry.type === "reward"))
  ) {
    return true;
  }
  return false;
}

/**
 * 完了待ちフラグ欠損で /break セットアップに落ちるのを防ぐ。
 * - 通常: restFirstPath かつ消化痕跡があるときだけ復元
 * - force（延長推奨通知など）: 痕跡がなくても完了UI＋延長導線へ寄せる
 */
export function recoverRestFirstFreeTimeAwaitingIfNeeded(
  options: { force?: boolean } = {}
): boolean {
  if (!options.force && wasSessionContinueRecentlyDismissed()) return false;
  const state = useAppStore.getState();
  if (state.currentBlock) return false;
  if (state.freeTimeAwaitingContinue) return false;
  // 稼働中の勉強時計があるときは休憩完了UIを作らない
  if (state.isStudying && state.studyingStartedAt != null) return false;
  if (state.isStudying) return false;
  // 予約完了待ち中は休憩完了UIを作らない
  if (isStudyPickupAwaitingFlow(state)) return false;

  const hasProgress = hasRestFirstFreeTimeProgress(state);
  if (options.force) {
    // 通知タップ意図を優先（完全空でも最小の完了待ちを作る）
  } else if (!state.restFirstPath || !hasProgress) {
    return false;
  }

  const doneMinutes = Math.max(
    state.freeTimeCompletedMinutes ?? 0,
    state.plan?.tensionBonusDoneMinutes ?? 0,
    state.plan?.rewardDoneMinutes ?? 0,
    1
  );

  useAppStore.setState({
    restFirstPath: true,
    freeTimeAwaitingContinue: true,
    freeTimeContinueMode: "study-setup",
    freeTimeCompletedMinutes: doneMinutes,
    restFirstExtensionActive: false,
    restFirstSpecialFreeTimeOnly: false,
  });
  return true;
}

/**
 * 勉強中フリータイムの完了待ち欠損を復元（/session?extend=1 など）。
 */
export function recoverStudyingFreeTimeAwaitingIfNeeded(
  options: { force?: boolean } = {}
): boolean {
  const state = useAppStore.getState();
  if (state.currentBlock) return false;
  if (state.freeTimeAwaitingContinue) return false;
  // 稼働中の勉強時計があるときは完了待ちを捏造しない
  if (state.isStudying && state.studyingStartedAt != null) return false;

  const studyingLike =
    state.isStudying || !!state.plan?.v4Studying;
  const hasProgress =
    (state.freeTimeCompletedMinutes ?? 0) > 0 ||
    (state.freeTimeExtensionCount ?? 0) > 0 ||
    (state.plan?.rewardDoneMinutes ?? 0) > 0;

  if (options.force) {
    if (!studyingLike && !hasProgress) return false;
  } else if (!studyingLike || !hasProgress) {
    return false;
  }

  useAppStore.setState({
    isStudying: true,
    freeTimeAwaitingContinue: true,
    freeTimeContinueMode: "resume-study",
    freeTimeCompletedMinutes: Math.max(
      state.freeTimeCompletedMinutes ?? 0,
      1
    ),
    restFirstPath: false,
    restFirstExtensionActive: false,
    restFirstSpecialFreeTimeOnly: false,
  });
  return true;
}
