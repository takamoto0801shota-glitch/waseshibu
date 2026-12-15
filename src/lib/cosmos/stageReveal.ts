import {
  bodyProgressRatio,
  resolveDisplayBodyId,
} from "@/lib/cosmos/progress";
import {
  evolutionStageFromProgress,
  type EvolutionStage,
} from "@/lib/cosmos/evolutionStage";
import type { CelestialId, CosmosProgress } from "@/lib/cosmos/types";

/** 勉強開始時点の天体ステージ（終了演出の「from」） */
export type StudyingStageBaseline = {
  bodyId: CelestialId;
  stage: EvolutionStage;
  progress01: number;
};

/** /complete で再生する成長ハイライト */
export type PendingCosmosStageReveal = {
  bodyId: CelestialId;
  fromStage: EvolutionStage;
  toStage: EvolutionStage;
  /** 0–1 実際の進捗（見た目アニメ用） */
  fromProgress: number;
  toProgress: number;
};

export function snapshotStudyingBaseline(
  cosmos: CosmosProgress
): StudyingStageBaseline {
  const bodyId = resolveDisplayBodyId(cosmos);
  const progress01 = bodyProgressRatio(cosmos, bodyId);
  return {
    bodyId,
    stage: evolutionStageFromProgress(progress01),
    progress01,
  };
}

/**
 * 勉強開始ベースライン → 確定後 cosmos から再生用ペイロードを作る。
 * ベースラインが無いときは commit 直前の cosmos を from にする。
 */
export function buildPendingCosmosStageReveal(args: {
  baseline: StudyingStageBaseline | null;
  cosmosBeforeCommit: CosmosProgress;
  cosmosAfter: CosmosProgress;
}): PendingCosmosStageReveal {
  const { baseline, cosmosBeforeCommit, cosmosAfter } = args;
  const bodyId =
    baseline?.bodyId ?? resolveDisplayBodyId(cosmosAfter);
  const fromProgress =
    baseline?.progress01 ??
    bodyProgressRatio(cosmosBeforeCommit, bodyId);
  const toProgress = bodyProgressRatio(cosmosAfter, bodyId);
  const fromStage = evolutionStageFromProgress(fromProgress);
  const toStage = evolutionStageFromProgress(toProgress);
  return {
    bodyId,
    fromStage: Math.min(fromStage, toStage) as EvolutionStage,
    toStage: Math.max(fromStage, toStage) as EvolutionStage,
    fromProgress: Math.min(fromProgress, toProgress),
    toProgress: Math.max(fromProgress, toProgress),
  };
}

/** PlanetVisual に渡す「その Stage らしい」進捗（帯の中央寄り） */
export function displayProgressForStage(stage: EvolutionStage): number {
  if (stage >= 10) return 1;
  return (stage - 1) / 10 + 0.08;
}

/** 表示用の成長％（最低1、最大でも差分に忠実） */
export function grownPercentLabel(
  fromProgress: number,
  toProgress: number
): number {
  const raw = Math.round((toProgress - fromProgress) * 1000) / 10;
  if (raw <= 0) return 0;
  if (raw < 1) return 1;
  return Math.min(100, Math.round(raw));
}

/** ゲージ／惑星共通のイージング（closing 再生） */
export function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

/**
 * 短い勉強でもステージ内の見た目差が分かるよう、
 * 再生中だけローカル進捗を少し大げさにマッピングする（保存値は変えない）。
 * `t` は 0–1（生の経過比率）。内部で easeOutCubic。
 */
export function delightProgressForPlayback(
  fromProgress: number,
  toProgress: number,
  t: number
): number {
  const eased = easeOutCubic(t);
  const real = fromProgress + (toProgress - fromProgress) * eased;
  const span = Math.max(0, toProgress - fromProgress);
  // 差分がごく小さいとき、ステージ帯の 12% 分だけ視覚的に伸ばす
  if (span < 0.012) {
    const boost = 0.012 * eased;
    return Math.min(1, fromProgress + boost);
  }
  return real;
}
