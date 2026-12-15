import {
  buildProjectedSchedule,
} from "./roadmapPlanner";
import { normalizeMode, optimizeRhythmForBudget } from "./rhythmCoach";
import { TENSION_BONUS_STEP_ID } from "./tensionBonus";
import { DailyPlan, RoadmapStep } from "./types";

/** ロードマップ手順列から今日の時間目標を集計（テンション枠は除外） */
export function sumRoadmapTargets(steps: RoadmapStep[]): {
  studyMinutes: number;
  rewardMinutes: number;
} {
  let studyMinutes = 0;
  let rewardMinutes = 0;

  for (const step of steps) {
    if (step.minutes == null) continue;
    if (step.type === "study") {
      studyMinutes += step.minutes;
    } else if (step.type === "reward" && step.id !== TENSION_BONUS_STEP_ID) {
      rewardMinutes += step.minutes;
    }
  }

  return { studyMinutes, rewardMinutes };
}

/** 案A: ロードマップ合計にプラン目標を追従させる */
export function alignPlanFromRoadmapSteps(
  plan: DailyPlan,
  steps: RoadmapStep[]
): DailyPlan {
  const aligned: DailyPlan = { ...plan, roadmapSteps: steps };
  const rawTotals = sumRoadmapTargets(steps);

  if (plan.openEnded) {
    return {
      ...aligned,
      targetStudyMinutes: Math.max(rawTotals.studyMinutes, plan.studyDoneMinutes),
      targetRewardMinutes: Math.max(
        rawTotals.rewardMinutes,
        plan.rewardDoneMinutes
      ),
    };
  }

  const inSession =
    (plan.log ?? []).length > 0 ||
    plan.studyDoneMinutes > 0 ||
    plan.rewardDoneMinutes > 0;

  const preFiltered: DailyPlan = {
    ...aligned,
    targetStudyMinutes: rawTotals.studyMinutes,
    targetRewardMinutes: rawTotals.rewardMinutes,
    rhythm: optimizeRhythmForBudget(
      plan.mode,
      rawTotals.studyMinutes,
      rawTotals.rewardMinutes
    ),
  };
  const totals = inSession ? rawTotals : getFilteredScheduleTotals(preFiltered);

  let targetStudyMinutes = totals.studyMinutes;
  let targetRewardMinutes = totals.rewardMinutes;
  if (inSession) {
    targetStudyMinutes = Math.max(targetStudyMinutes, plan.studyDoneMinutes);
    targetRewardMinutes = Math.max(targetRewardMinutes, plan.rewardDoneMinutes);
  }

  return {
    ...aligned,
    targetStudyMinutes,
    targetRewardMinutes,
    rhythm: optimizeRhythmForBudget(
      plan.mode,
      targetStudyMinutes,
      targetRewardMinutes
    ),
  };
}

/** ロードマップ編集後のプランから「今日の時間」合計（勉強＋自由）を得る */
export function totalMinutesFromPlan(plan: DailyPlan): number {
  const aligned = plan.openEnded
    ? plan
    : plan.roadmapSteps?.length
      ? alignPlanFromRoadmapSteps(plan, plan.roadmapSteps)
      : plan;
  return aligned.targetStudyMinutes + aligned.targetRewardMinutes;
}

/**
 * フィルター適用後のスケジュール合計（表示・ゲージ・完了判定・プラン目標の正）。
 * 10分フィルター・フリータイム上限・10分単位四捨五入を buildProjectedSchedule 経由で反映。
 * テンション枠は「今日の時間」外のため含めない。
 */
export function getFilteredScheduleTotals(plan: DailyPlan): {
  studyMinutes: number;
  rewardMinutes: number;
} {
  const mode = normalizeMode(plan.mode);
  const rhythm =
    plan.rhythm ??
    optimizeRhythmForBudget(
      mode,
      plan.targetStudyMinutes,
      plan.targetRewardMinutes
    );
  const includePreStudy = false;

  const segments = buildProjectedSchedule(
    plan.targetStudyMinutes,
    plan.targetRewardMinutes,
    rhythm.studyMinutes,
    mode,
    includePreStudy
  );

  return {
    studyMinutes: segments
      .filter((segment) => segment.type === "study")
      .reduce((sum, segment) => sum + segment.minutes, 0),
    rewardMinutes: segments
      .filter((segment) => segment.type === "reward")
      .reduce((sum, segment) => sum + segment.minutes, 0),
  };
}

/** プラン目標をフィルター後の実効分数に揃える */
export function alignPlanTargetsWithFilter(plan: DailyPlan): DailyPlan {
  if (
    plan.openEnded ||
    (plan.log ?? []).length > 0 ||
    plan.studyDoneMinutes > 0 ||
    plan.rewardDoneMinutes > 0
  ) {
    return plan;
  }

  const totals = getFilteredScheduleTotals(plan);
  const aligned: DailyPlan = {
    ...plan,
    targetStudyMinutes: totals.studyMinutes,
    targetRewardMinutes: totals.rewardMinutes,
  };

  if (
    aligned.targetStudyMinutes === plan.targetStudyMinutes &&
    aligned.targetRewardMinutes === plan.targetRewardMinutes &&
    aligned.rhythm === plan.rhythm
  ) {
    return plan;
  }

  return {
    ...aligned,
    rhythm: optimizeRhythmForBudget(
      aligned.mode,
      aligned.targetStudyMinutes,
      aligned.targetRewardMinutes
    ),
  };
}
