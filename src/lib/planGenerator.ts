import { todayStrJST } from "./dateUtils";
import {
  normalizeMode,
  optimizeRhythmForBudget,
  resolveEffectiveRewardBudget,
} from "./rhythmCoach";
import { alignPlanFromRoadmapSteps } from "./scheduleTotals";
import { alignPlanTargetsWithFilter } from "./scheduleTotals";
import { isV4StudyingPlan } from "./v4Session";
import { isTensionBonusBlockId } from "./tensionBonus";
import { splitTotalMinutesByMode } from "./todayTimeSplit";
import {
  DailyPlan,
  defaultRewardMinutesFromStudy,
  ScheduleBlock,
  UserProfile,
} from "./types";

export { normalizeMode } from "./rhythmCoach";

export function createDailyPlanFromTotal(
  profile: UserProfile,
  totalMinutes: number
): DailyPlan {
  const mode = normalizeMode(profile.mode);
  const { studyMinutes, rewardMinutes } = splitTotalMinutesByMode(
    mode,
    totalMinutes
  );
  return createDailyPlan(profile, studyMinutes, rewardMinutes);
}

export function createDailyPlan(
  profile: UserProfile,
  studyMinutes: number,
  rewardMinutes: number
): DailyPlan {
  const mode = normalizeMode(profile.mode);
  const rhythm = optimizeRhythmForBudget(mode, studyMinutes, rewardMinutes);
  const effectiveReward = resolveEffectiveRewardBudget(
    mode,
    studyMinutes,
    rewardMinutes,
    rhythm
  );
  return alignPlanTargetsWithFilter({
    mode,
    targetStudyMinutes: studyMinutes,
    targetRewardMinutes: effectiveReward,
    rhythm,
    log: [],
    studyDoneMinutes: 0,
    rewardDoneMinutes: 0,
    sessionCount: 0,
  });
}

export function normalizeDailyPlan(plan: DailyPlan): DailyPlan {
  const mode = normalizeMode(plan.mode);
  const targetStudyMinutes = plan.targetStudyMinutes ?? 120;
  const userRewardMinutes =
    plan.targetRewardMinutes ??
    defaultRewardMinutesFromStudy(targetStudyMinutes);
  const rhythm =
    plan.rhythm ??
    optimizeRhythmForBudget(mode, targetStudyMinutes, userRewardMinutes);
  const targetRewardMinutes = resolveEffectiveRewardBudget(
    mode,
    targetStudyMinutes,
    userRewardMinutes,
    rhythm
  );
  const base: DailyPlan = {
    ...plan,
    mode,
    targetStudyMinutes,
    targetRewardMinutes,
    rhythm,
  };
  if (Array.isArray(plan.roadmapSteps) && plan.roadmapSteps.length > 0) {
    try {
      return alignPlanFromRoadmapSteps(base, plan.roadmapSteps);
    } catch {
      return base;
    }
  }
  return alignPlanTargetsWithFilter(base);
}

export function getDaysUntilTest(testDate: string): number | null {
  if (!testDate) return null;
  const today = todayStrJST();
  const todayMs = new Date(`${today}T12:00:00+09:00`).getTime();
  const testMs = new Date(`${testDate}T12:00:00+09:00`).getTime();
  const diff = Math.round((testMs - todayMs) / 86400000);
  return diff >= 0 ? diff : null;
}

/** 勉強＋自由時間の合計消化 */
export function getTotalDoneMinutes(plan: DailyPlan): number {
  return plan.studyDoneMinutes + plan.rewardDoneMinutes;
}

export function getRemainingStudyMinutes(plan: DailyPlan): number {
  const targets = normalizeDailyPlan(plan);
  return Math.max(0, targets.targetStudyMinutes - plan.studyDoneMinutes);
}

export function getRemainingRewardMinutes(plan: DailyPlan): number {
  const targets = normalizeDailyPlan(plan);
  return Math.max(0, targets.targetRewardMinutes - plan.rewardDoneMinutes);
}

/** 設定時間に対する残り（勉強＋自由時間） */
export function getRemainingTotalMinutes(plan: DailyPlan): number {
  return getRemainingStudyMinutes(plan) + getRemainingRewardMinutes(plan);
}

export function getTargetTotalMinutes(plan: DailyPlan): number {
  const normalized = normalizeDailyPlan(plan);
  return normalized.targetStudyMinutes + normalized.targetRewardMinutes;
}

function liveBlockMinutes(
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number
): number {
  if (!currentBlock) return 0;
  return Math.max(
    0,
    (currentBlock.durationMinutes * 60 - remainingSeconds) / 60
  );
}

/** 現在ブロックの経過を含む勉強時間のリアルタイム消化 */
export function getLiveStudyMinutes(
  plan: DailyPlan,
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number
): number {
  const targets = normalizeDailyPlan(plan);
  let minutes = plan.studyDoneMinutes;
  if (currentBlock?.type === "study") {
    minutes += liveBlockMinutes(currentBlock, remainingSeconds);
  }
  if (plan.openEnded && !plan.openEndedFinished) {
    return minutes;
  }
  return Math.min(targets.targetStudyMinutes, minutes);
}

/** 現在ブロックの経過を含む自由時間のリアルタイム消化 */
export function getLiveRewardMinutes(
  plan: DailyPlan,
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number
): number {
  const targets = normalizeDailyPlan(plan);
  let minutes = plan.rewardDoneMinutes;
  if (
    currentBlock?.type === "reward" &&
    !isTensionBonusBlockId(currentBlock.id)
  ) {
    minutes += liveBlockMinutes(currentBlock, remainingSeconds);
  }
  if (plan.openEnded && !plan.openEndedFinished) {
    return minutes;
  }
  return Math.min(targets.targetRewardMinutes, minutes);
}

/** 勉強＋自由の合計消化（表示用） */
export function getLiveTotalMinutes(
  plan: DailyPlan,
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number
): number {
  return (
    getLiveStudyMinutes(plan, currentBlock, remainingSeconds) +
    getLiveRewardMinutes(plan, currentBlock, remainingSeconds)
  );
}

export function isPlanComplete(plan: DailyPlan): boolean {
  if (plan.pendingStudySetup) return false;
  if (isV4StudyingPlan(plan)) return false;
  if (plan.v4Finished) return true;
  if (plan.openEnded && !plan.openEndedFinished) return false;
  return (
    getRemainingStudyMinutes(plan) <= 0 &&
    getRemainingRewardMinutes(plan) <= 0
  );
}
