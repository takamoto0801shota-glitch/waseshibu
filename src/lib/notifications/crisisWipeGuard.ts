/**
 * 危機 wipe と完了待ち再予約の競合制御（C6）。
 * 古い wipe が新しい予約を消さない／握りつぶさないための純ロジック。
 */

export type CrisisWipeContinueDecision =
  | "continue"
  | "abort-before-purge"
  | "resync-after-purge";

/**
 * wipe の await 前後で「この wipe を続行してよいか」。
 * - wipe 解除 or fence 更新 → 新しい予約側が勝つ
 * - purge 前なら purge 自体をしない
 * - purge 後なら desired があれば再 sync が必要
 */
export function decideCrisisWipeContinuation(input: {
  wipeActive: boolean;
  fenceAtStart: number;
  fenceNow: number;
  /** purge 完了後か */
  purgeCompleted: boolean;
  hasDesiredBooking: boolean;
}): CrisisWipeContinueDecision {
  const fenceMatches = input.fenceAtStart === input.fenceNow;
  const stillWiping = input.wipeActive && fenceMatches;

  if (stillWiping) return "continue";

  if (!input.purgeCompleted) {
    return "abort-before-purge";
  }

  // purge 済みだが wipe が解除／世代更新された → 新予約を巻き込みうる
  if (input.hasDesiredBooking) {
    return "resync-after-purge";
  }
  return "abort-before-purge";
}

/** 完了待ち hooks の handled key（成功時のみセット。endsAt を含め世代混同を防ぐ） */
export function buildFreeTimeAwaitingCrisisHandledKey(input: {
  phase: "early" | "grace" | "awaiting";
  endsAt: number | null | undefined;
  returnUrl: string;
}): string {
  const ends =
    input.endsAt != null && Number.isFinite(input.endsAt)
      ? String(Math.trunc(input.endsAt))
      : "none";
  return `${input.phase}:${ends}:${input.returnUrl}`;
}

/**
 * handled key を成功印として残してよいか。
 * wipe 中や失敗時は残さない（再試行を永久に止めない）。
 */
export function shouldRetainAwaitingCrisisHandledKey(input: {
  scheduleOk: boolean;
  wipeActive: boolean;
}): boolean {
  return input.scheduleOk && !input.wipeActive;
}

/**
 * M1: cancelAllCrisisForExtend 後に wipe sticky を残すか。
 * 延長中の残留掃除だけ sticky。ホーム／勉強開始は再予約拒否が残らないよう clear する。
 */
export function shouldRetainWipeAfterCancelAll(reason: string): boolean {
  const r = String(reason ?? "");
  if (r.includes("pickup-extend")) return true;
  if (r.includes("extend-free-time")) return true;
  if (r.startsWith("extend")) return true;
  // cancel-all の reason が素の "extend" のときも残留掃除
  if (r === "extend" || r.endsWith(":extend")) return true;
  return false;
}
