/** 終了確認 → 今回の集中 のあいだに挟む「今日の記録」演出のタイミング */

export type SessionProofPhase = "streak" | "result";

/** ストリーク表示開始からの経過で結果カードを出す */
export const SESSION_PROOF_RESULT_AT_MS = 1100;

export function sessionProofPhaseAt(elapsedMs: number): SessionProofPhase {
  if (elapsedMs >= SESSION_PROOF_RESULT_AT_MS) return "result";
  return "streak";
}
