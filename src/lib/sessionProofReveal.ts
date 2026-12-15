/** 終了確認 → 今回の集中 のあいだに挟む「今日の記録」演出 */

export type SessionProofPhase = "result";

export function sessionProofPhaseAt(_elapsedMs: number): SessionProofPhase {
  return "result";
}
