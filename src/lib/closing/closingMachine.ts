export type ClosingPhase =
  | "intro"
  | "evolution"
  | "result"
  | "nextTease"
  | "done";

const ORDER: ClosingPhase[] = [
  "intro",
  "evolution",
  "result",
  "nextTease",
  "done",
];

/** 各フェーズの目安表示時間（ms）。evolution はアニメ完了コールバック優先 */
export const CLOSING_PHASE_MS: Record<ClosingPhase, number> = {
  intro: 900,
  evolution: 4200,
  result: 2200,
  nextTease: 0, // CTA 待ち
  done: 0,
};

/** EarthStageTransition の onComplete までの時間（stage 上昇あり／なし） */
export const CLOSING_EVOLUTION_COMPLETE_MS = {
  stageUp: 4400,
  same: 3600,
} as const;

/**
 * ゲージが「今の進捗」に到達するまでの時間。
 * nextTease（次の画面）の 1 秒前までに完了する。
 */
export function closingGaugeAnimMs(stageChanged: boolean): number {
  const evo = stageChanged
    ? CLOSING_EVOLUTION_COMPLETE_MS.stageUp
    : CLOSING_EVOLUTION_COMPLETE_MS.same;
  return Math.max(800, evo + CLOSING_PHASE_MS.result - 1000);
}

export function nextClosingPhase(phase: ClosingPhase): ClosingPhase {
  const i = ORDER.indexOf(phase);
  if (i < 0 || i >= ORDER.length - 1) return "done";
  return ORDER[i + 1]!;
}

export function closingPhaseIndex(phase: ClosingPhase): number {
  return Math.max(0, ORDER.indexOf(phase));
}
