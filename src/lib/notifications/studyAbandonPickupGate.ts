/**
 * 勉強中の離脱お迎え — 通知ゲート（純関数）。
 * screenPowerOn が true と断言できない限り通知しない。
 */

export const STUDY_ABANDON_HIDDEN_MS = 30_000;

export type StudyAbandonVisibility = "visible" | "hidden" | "prerender";

export type StudyAbandonGateInput = {
  studyRunning: boolean;
  visibility: StudyAbandonVisibility;
  /** true=ON / false=OFF / null=判定不能（通知禁止） */
  screenPowerOn: boolean | null;
  /** hidden になってからの経過 ms */
  hiddenElapsedMs: number;
  alreadyNotifiedThisHiddenPeriod: boolean;
  notificationPermission: NotificationPermission | "unsupported";
  hasPushSubscription: boolean;
};

export type StudyAbandonGateResult = {
  action: "notify" | "wait" | "skip";
  reason: string;
};

export function evaluateStudyAbandonPickup(
  input: StudyAbandonGateInput
): StudyAbandonGateResult {
  if (!input.studyRunning) {
    return { action: "skip", reason: "not-study-running" };
  }

  if (input.visibility !== "hidden") {
    return { action: "skip", reason: "not-hidden" };
  }

  if (input.screenPowerOn === null) {
    return {
      action: "skip",
      reason: "screen-power-unknown-do-not-notify",
    };
  }

  if (input.screenPowerOn === false) {
    return { action: "skip", reason: "screen-power-off" };
  }

  // screenPowerOn === true のみここから先へ
  if (input.alreadyNotifiedThisHiddenPeriod) {
    return { action: "skip", reason: "already-notified-this-hidden-period" };
  }

  if (input.notificationPermission === "unsupported") {
    return { action: "skip", reason: "notification-unsupported" };
  }

  if (input.notificationPermission !== "granted") {
    return { action: "skip", reason: "notification-permission-denied" };
  }

  if (!input.hasPushSubscription) {
    return { action: "skip", reason: "no-push-subscription" };
  }

  if (input.hiddenElapsedMs < STUDY_ABANDON_HIDDEN_MS) {
    return {
      action: "wait",
      reason: `hidden-elapsed-${input.hiddenElapsedMs}<${STUDY_ABANDON_HIDDEN_MS}`,
    };
  }

  return { action: "notify", reason: "all-conditions-met" };
}
