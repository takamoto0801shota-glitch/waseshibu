import type { CelestialId } from "./types";
import { clamp01 } from "./progress";

/** 10段階の惑星進化（進捗比率から導出。永続データは触らない） */
export type EvolutionStage = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export const EVOLUTION_STAGE_COUNT = 10;

/**
 * 進捗 0–1 → Stage 1–10。
 * 0% は Stage 1、100% は Stage 10。
 * 各ステージは等幅 10%（小さな勉強でも stageLocal が進む）。
 */
export function evolutionStageFromProgress(progress01: number): EvolutionStage {
  const p = clamp01(progress01);
  if (p >= 1) return 10;
  return (Math.min(9, Math.floor(p * EVOLUTION_STAGE_COUNT)) + 1) as EvolutionStage;
}

/** 現在ステージ内の進捗 0–1（粒子数・塊の密度などに使う） */
export function evolutionStageLocalProgress(progress01: number): number {
  const p = clamp01(progress01);
  if (p >= 1) return 1;
  return (p * EVOLUTION_STAGE_COUNT) % 1;
}

/** i18n キー: 共通、または stage8/9 は天体別 */
export function evolutionStageLabelKey(
  stage: EvolutionStage,
  bodyId?: CelestialId
): string {
  if (stage === 8 || stage === 9) {
    return `cosmos.evolution.stage${stage}.${bodyId ?? "earth"}`;
  }
  return `cosmos.evolution.stage${stage}`;
}

/**
 * 個別アセットパス。
 * 例: /cosmos/evolution/earth/stage-03.png
 * ファイルが無い場合は PlanetVisual が合成フォールバックを使う。
 */
export function evolutionStageAssetPath(
  id: CelestialId,
  stage: EvolutionStage
): string {
  const n = String(stage).padStart(2, "0");
  return `/cosmos/evolution/${id}/stage-${n}.png`;
}

/** 旧4段階との互換（canvas / 既存 CSS クラス用） */
export function evolutionToFormationBucket(
  stage: EvolutionStage
): "rock" | "atmosphere" | "ocean" | "complete" {
  if (stage <= 4) return "rock";
  if (stage <= 6) return "atmosphere";
  if (stage <= 8) return "ocean";
  return "complete";
}
