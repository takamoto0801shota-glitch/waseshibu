/** 終了確認 → 今回の集中 のあいだに挟む「できた実感」演出のタイミング */

export type SessionProofPhase = "streak" | "result" | "done";

/** ストリーク表示開始からの経過で次フェーズへ */
export const SESSION_PROOF_RESULT_AT_MS = 1100;
/** 全体尺（自動で今回の集中へ） */
export const SESSION_PROOF_DONE_AT_MS = 3000;

export function sessionProofPhaseAt(elapsedMs: number): SessionProofPhase {
  if (elapsedMs >= SESSION_PROOF_DONE_AT_MS) return "done";
  if (elapsedMs >= SESSION_PROOF_RESULT_AT_MS) return "result";
  return "streak";
}
