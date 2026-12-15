/**
 * H2: FT 危機 cover 後の pickup 危機 purge 再試行方針（純関数）。
 *
 * - FT 未同期では purge しない（欠報優先）
 * - 古い generation の pending では新しい cover 以外を根拠にしない
 * - purge 失敗時は pending を残し、次回 resync で再試行可能にする
 */

export type PendingPickupCrisisPurge = {
  coverFireAt: number;
  coverGen: number;
};

export type PickupCrisisPurgeDecision =
  | { action: "skip"; reason: "ft-not-covering" }
  | { action: "clear-pending"; reason: "no-longer-needed" }
  | {
      action: "purge";
      coverFireAt: number;
      coverGen: number;
      reason: "cover-active" | "retry-pending";
    };

/**
 * FT が現行 desired で cover できているか（fireAt/gen 一致必須）。
 * pickupBase 判定は呼び出し側の doesFtCrisisCoverPickupCrisis に任せる前提で、
 * ここでは「同期成功した cover 根拠」だけを見る。
 */
export function hasActiveFtCoverForPickupPurge(input: {
  desiredFireAt: number | null;
  desiredReturnUrl: string | null;
  fullySynced: boolean;
  syncedFireAt: number | null;
  syncedGen: number | null;
  currentGen: number;
}): boolean {
  if (
    input.desiredFireAt == null ||
    !Number.isFinite(input.desiredFireAt) ||
    input.desiredReturnUrl == null
  ) {
    return false;
  }
  if (!input.fullySynced) return false;
  if (input.syncedFireAt == null || input.syncedGen == null) return false;
  if (input.syncedGen !== input.currentGen) return false;
  if (input.syncedFireAt !== input.desiredFireAt) return false;
  return true;
}

/**
 * 古い pending が現在の cover と一致するか。
 * 不一致なら「古い gen の削除根拠」としては使わない。
 */
export function isPendingPurgeCurrent(input: {
  pending: PendingPickupCrisisPurge | null;
  coverFireAt: number;
  coverGen: number;
}): boolean {
  if (!input.pending) return false;
  return (
    input.pending.coverFireAt === input.coverFireAt &&
    input.pending.coverGen === input.coverGen
  );
}

/**
 * purge を試みるか／pending を消すかの決定。
 * cover 中は常に purge してよい（冪等）。失敗時は pending を残す。
 */
export function decidePickupCrisisPurgeAttempt(input: {
  desiredFireAt: number | null;
  desiredReturnUrl: string | null;
  fullySynced: boolean;
  syncedFireAt: number | null;
  syncedGen: number | null;
  currentGen: number;
  /** cover ポリシー本体が true のときだけ purge（shared window / pickup-complete） */
  ftCoversPickup: boolean;
  pending: PendingPickupCrisisPurge | null;
}): PickupCrisisPurgeDecision {
  const covering = hasActiveFtCoverForPickupPurge(input) && input.ftCoversPickup;

  if (!covering) {
    if (input.pending) {
      return { action: "clear-pending", reason: "no-longer-needed" };
    }
    return { action: "skip", reason: "ft-not-covering" };
  }

  const coverFireAt = input.syncedFireAt!;
  const coverGen = input.syncedGen!;
  const retrying = isPendingPurgeCurrent({
    pending: input.pending,
    coverFireAt,
    coverGen,
  });

  return {
    action: "purge",
    coverFireAt,
    coverGen,
    reason: retrying || input.pending != null ? "retry-pending" : "cover-active",
  };
}

/** purge 試行後の pending 更新（成功で消す／失敗で現行 cover を記録） */
export function nextPendingAfterPurgeAttempt(input: {
  coverFireAt: number;
  coverGen: number;
  purgeOk: boolean;
}): PendingPickupCrisisPurge | null {
  if (input.purgeOk) return null;
  return {
    coverFireAt: input.coverFireAt,
    coverGen: input.coverGen,
  };
}

/**
 * リロード後など: pending だけ残っていても、現行 cover が無ければ消す。
 * 現行 cover があれば再試行対象として残す／作る。
 */
export function reconcilePendingPurgeAfterReload(input: {
  pending: PendingPickupCrisisPurge | null;
  desiredFireAt: number | null;
  desiredReturnUrl: string | null;
  fullySynced: boolean;
  syncedFireAt: number | null;
  syncedGen: number | null;
  currentGen: number;
  ftCoversPickup: boolean;
}): PendingPickupCrisisPurge | null {
  const decision = decidePickupCrisisPurgeAttempt({
    ...input,
    pending: input.pending,
  });
  if (decision.action === "purge") {
    return {
      coverFireAt: decision.coverFireAt,
      coverGen: decision.coverGen,
    };
  }
  return null;
}
