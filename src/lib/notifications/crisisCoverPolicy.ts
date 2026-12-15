/**
 * H2: FT 危機がお迎え危機を cover できるかの純判定。
 * desired/anchor の存在だけでは true にしない（サーバー同期成功＋世代一致が必須）。
 */

/**
 * M15: 危機の一本化窓（自由時間終了 E ↔ お迎え開始 T）。
 * 危機タイムライン最終段（E+15）までカバーできるよう 15 分。
 */
export const SHARED_CRISIS_EVENT_WINDOW_MS = 15 * 60_000;

/**
 * M15: ラダーの一本化窓（FT 終了ラダー vs お迎えラダー）。
 * 旧仕様の 2 分。危機用 15 分とは分離し、FT 終了ラダーの過剰抑制を防ぐ。
 */
export const SHARED_LADDER_EVENT_WINDOW_MS = 2 * 60_000;

export type FtCrisisCoverInput = {
  /** 現行 desired の primary fireAt（E+offset） */
  desiredFireAt: number | null;
  desiredReturnUrl: string | null;
  /** 危機タイムライン基準時刻 E（primary − first offset） */
  crisisBaseAt: number | null;
  /** サーバー必須段が揃って同期完了したか */
  fullySynced: boolean;
  syncedFireAt: number | null;
  /** 同期完了時の crisisNoReturnGen */
  syncedGen: number | null;
  /** 現在の crisisNoReturnGen */
  currentGen: number;
  pickupBaseAt: number;
  sharedWindowMs: number;
};

/**
 * pickup 危機を消してよいのは、現行 desired と同じ fireAt/gen で
 * サーバー予約が成功しているときだけ。
 */
export function doesFtCrisisCoverPickupCrisis(
  input: FtCrisisCoverInput
): boolean {
  if (
    input.desiredFireAt == null ||
    !Number.isFinite(input.desiredFireAt) ||
    input.desiredReturnUrl == null
  ) {
    return false;
  }
  if (!input.fullySynced) return false;
  if (input.syncedFireAt == null || input.syncedGen == null) return false;
  // 古い成功記録で新しい世代を cover しない
  if (input.syncedGen !== input.currentGen) return false;
  if (input.syncedFireAt !== input.desiredFireAt) return false;

  const url = input.desiredReturnUrl;
  if (url.includes("pickup-complete")) return true;

  if (
    input.crisisBaseAt != null &&
    Number.isFinite(input.crisisBaseAt) &&
    Math.abs(input.crisisBaseAt - input.pickupBaseAt) <= input.sharedWindowMs
  ) {
    return true;
  }
  return false;
}
