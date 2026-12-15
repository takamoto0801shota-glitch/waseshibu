import {
  bodyProgressRatio,
  resolveDisplayBodyId,
} from "@/lib/cosmos/progress";
import {
  EVOLUTION_STAGE_COUNT,
  evolutionStageFromProgress,
  type EvolutionStage,
} from "@/lib/cosmos/evolutionStage";
import type { StudyingStageBaseline } from "@/lib/cosmos/stageReveal";
import { CELESTIAL_DEFS, type CelestialId, type CosmosProgress } from "@/lib/cosmos/types";

export type StudyRewardChangeKind =
  | "micro"
  | "gather"
  | "collide"
  | "stage_up";

/** 勉強終了の確定リワード（UI・通知が同じ結果を参照） */
export type StudyCompletionReward = {
  rewardId: string;
  studySeconds: number;
  studyMinutes: number;
  bodyId: CelestialId;
  progressBefore: number;
  progressAfter: number;
  beforeStage: EvolutionStage;
  afterStage: EvolutionStage;
  stageChanged: boolean;
  changeKind: StudyRewardChangeKind;
  /** Stage 10 完了時は null */
  nextStage: EvolutionStage | null;
  minutesToNextStage: number;
  consumed: boolean;
  createdAt: number;
};

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

function newRewardId(): string {
  return `scr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/** 次 Stage 境界（0–1）。Stage 10 完了後は 1 */
export function progressBoundaryForStage(stage: EvolutionStage): number {
  if (stage >= 10) return 1;
  return stage / EVOLUTION_STAGE_COUNT;
}

/** 現在 progress から次 Stage までの不足分（分・切り上げ）。完成済みは 0 */
export function minutesToNextEvolutionStage(
  bodyId: CelestialId,
  progress01: number
): { nextStage: EvolutionStage | null; minutesToNextStage: number } {
  const p = clamp01(progress01);
  const stage = evolutionStageFromProgress(p);
  if (stage >= 10 || p >= 1) {
    return { nextStage: null, minutesToNextStage: 0 };
  }
  const nextStage = (stage + 1) as EvolutionStage;
  const boundary = progressBoundaryForStage(stage);
  const target = CELESTIAL_DEFS[bodyId].targetSeconds;
  const needSeconds = Math.max(0, boundary * target - p * target);
  const minutesToNextStage = Math.max(1, Math.ceil(needSeconds / 60));
  return { nextStage, minutesToNextStage };
}

function resolveChangeKind(
  stageChanged: boolean,
  studySeconds: number,
  progressDelta: number
): StudyRewardChangeKind {
  if (stageChanged) return "stage_up";
  if (studySeconds >= 20 * 60 || progressDelta >= 0.06) return "collide";
  if (studySeconds >= 10 * 60 || progressDelta >= 0.03) return "gather";
  return "micro";
}

/** 出来事コピー用 i18n キー（closing.event.*）。必ず {stage} を渡す */
export function rewardEventMessageKey(
  reward: StudyCompletionReward
): `closing.event.${StudyRewardChangeKind}` {
  return `closing.event.${reward.changeKind}`;
}

export function buildStudyCompletionReward(args: {
  baseline: StudyingStageBaseline | null;
  cosmosBeforeCommit: CosmosProgress;
  cosmosAfter: CosmosProgress;
  studySeconds: number;
}): StudyCompletionReward {
  const { baseline, cosmosBeforeCommit, cosmosAfter, studySeconds } = args;
  const bodyId = baseline?.bodyId ?? resolveDisplayBodyId(cosmosAfter);
  const progressBefore = clamp01(
    baseline?.progress01 ?? bodyProgressRatio(cosmosBeforeCommit, bodyId)
  );
  const progressAfter = clamp01(bodyProgressRatio(cosmosAfter, bodyId));
  const beforeStage = evolutionStageFromProgress(progressBefore);
  const afterStage = evolutionStageFromProgress(progressAfter);
  const stageChanged = afterStage > beforeStage;
  const progressDelta = Math.max(0, progressAfter - progressBefore);
  const safeSeconds = Math.max(0, Math.round(studySeconds));
  const { nextStage, minutesToNextStage } = minutesToNextEvolutionStage(
    bodyId,
    progressAfter
  );

  return {
    rewardId: newRewardId(),
    studySeconds: safeSeconds,
    studyMinutes: Math.max(0, Math.floor(safeSeconds / 60)),
    bodyId,
    progressBefore: Math.min(progressBefore, progressAfter),
    progressAfter: Math.max(progressBefore, progressAfter),
    beforeStage: Math.min(beforeStage, afterStage) as EvolutionStage,
    afterStage: Math.max(beforeStage, afterStage) as EvolutionStage,
    stageChanged,
    changeKind: resolveChangeKind(stageChanged, safeSeconds, progressDelta),
    nextStage,
    minutesToNextStage,
    consumed: false,
    createdAt: Date.now(),
  };
}

/** 予定勉強秒から仮リワード（Push 文言用・保存しない） */
export function projectStudyCompletionReward(args: {
  cosmos: CosmosProgress;
  studySeconds: number;
}): StudyCompletionReward {
  const { cosmos, studySeconds } = args;
  const bodyId = resolveDisplayBodyId(cosmos);
  const progressBefore = bodyProgressRatio(cosmos, bodyId);
  const target = CELESTIAL_DEFS[bodyId].targetSeconds;
  const add = Math.max(0, studySeconds);
  const progressAfter = clamp01(
    progressBefore + (target > 0 ? add / target : 0)
  );
  const beforeStage = evolutionStageFromProgress(progressBefore);
  const afterStage = evolutionStageFromProgress(progressAfter);
  const stageChanged = afterStage > beforeStage;
  const progressDelta = Math.max(0, progressAfter - progressBefore);
  const safeSeconds = Math.max(0, Math.round(studySeconds));
  const { nextStage, minutesToNextStage } = minutesToNextEvolutionStage(
    bodyId,
    progressAfter
  );

  return {
    rewardId: `proj_${Date.now().toString(36)}`,
    studySeconds: safeSeconds,
    studyMinutes: Math.max(0, Math.floor(safeSeconds / 60)),
    bodyId,
    progressBefore,
    progressAfter,
    beforeStage,
    afterStage,
    stageChanged,
    changeKind: resolveChangeKind(stageChanged, safeSeconds, progressDelta),
    nextStage,
    minutesToNextStage,
    consumed: false,
    createdAt: Date.now(),
  };
}

export function markRewardConsumed(
  reward: StudyCompletionReward
): StudyCompletionReward {
  return { ...reward, consumed: true };
}

export function isPlayableReward(
  reward: StudyCompletionReward | null | undefined
): reward is StudyCompletionReward {
  return !!reward && !reward.consumed && reward.studySeconds >= 0;
}

export function normalizeStudyCompletionReward(
  raw: unknown
): StudyCompletionReward | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<StudyCompletionReward>;
  if (typeof r.rewardId !== "string" || !r.rewardId) return null;
  if (typeof r.bodyId !== "string") return null;
  if (typeof r.progressBefore !== "number" || typeof r.progressAfter !== "number") {
    return null;
  }
  const beforeStage = Number(r.beforeStage) as EvolutionStage;
  const afterStage = Number(r.afterStage) as EvolutionStage;
  if (beforeStage < 1 || afterStage < 1 || beforeStage > 10 || afterStage > 10) {
    return null;
  }
  const changeKind = r.changeKind;
  if (
    changeKind !== "micro" &&
    changeKind !== "gather" &&
    changeKind !== "collide" &&
    changeKind !== "stage_up"
  ) {
    return null;
  }
  return {
    rewardId: r.rewardId,
    studySeconds: Math.max(0, Number(r.studySeconds) || 0),
    studyMinutes: Math.max(0, Number(r.studyMinutes) || 0),
    bodyId: r.bodyId as CelestialId,
    progressBefore: clamp01(r.progressBefore),
    progressAfter: clamp01(r.progressAfter),
    beforeStage,
    afterStage,
    stageChanged: Boolean(r.stageChanged),
    changeKind,
    nextStage:
      r.nextStage == null
        ? null
        : ((Math.min(10, Math.max(1, Number(r.nextStage))) as EvolutionStage) ||
          null),
    minutesToNextStage: Math.max(0, Number(r.minutesToNextStage) || 0),
    consumed: Boolean(r.consumed),
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
  };
}
