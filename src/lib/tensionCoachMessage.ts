import { getRemainingRewardMinutes, getRemainingStudyMinutes } from "./planGenerator";
import { normalizeMode, optimizeRhythmForBudget } from "./rhythmCoach";
import { getRoadmapCoachTimingFromSteps } from "./roadmapCoachTiming";
import {
  getScheduleHeadTiming,
  shouldIncludePreStudyReward,
  shouldIncludeTensionBonus,
} from "./roadmapPlanner";
import {
  effectiveRampStudyBlockIndex,
  getOpenEndedRampBaselineForPlan,
  getOpenEndedRampStartMinutes,
  getOpenEndedRampStudyMinutes,
  nextOpenEndedRampStudyBlockIndex,
  resolveOpenEndedStudyTension,
  shouldApplyOpenEndedStudyRamp,
} from "./openEndedPlan";
import { hasStrengthVariance } from "./studySubjectAssign";
import {
  getRhythmModeForTension,
  StudyTension,
} from "./studyTension";
import { isTensionBonusBlockId } from "./tensionBonus";
import { getI18nLocale, translate } from "./i18n";
import { DailyPlan, RoadmapStep, ScheduleBlock, UserProfile } from "./types";

export { getRoadmapCoachTimingFromSteps } from "./roadmapCoachTiming";

export function getRoadmapCoachTiming(
  plan: DailyPlan,
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number,
  profile?: UserProfile | null,
  todaySubjectIds?: string[],
  tension?: StudyTension | null,
  steps?: RoadmapStep[]
): {
  studyMinutes: number;
  rewardMinutes: number;
  minutesUntilBreak: number;
} {
  if (steps?.length) {
    return getRoadmapCoachTimingFromSteps(
      steps,
      plan,
      currentBlock,
      remainingSeconds
    );
  }

  const remStudy = getRemainingStudyMinutes(plan);
  const remReward = getRemainingRewardMinutes(plan);
  const includePreStudy = shouldIncludePreStudyReward(plan);
  const rhythmMode = getRhythmModeForTension(tension);
  const mode = normalizeMode(plan.mode);
  const rhythm =
    plan.rhythm ??
    optimizeRhythmForBudget(
      mode,
      plan.targetStudyMinutes ?? 0,
      plan.targetRewardMinutes ?? 0
    );
  const activeIds = plan.todaySubjectIds ?? todaySubjectIds ?? [];
  const extendForStrength = profile
    ? hasStrengthVariance(profile, activeIds)
    : false;
  const { studyMinutes: headStudy, rewardMinutes } = getScheduleHeadTiming(
    remStudy,
    remReward,
    rhythm.studyMinutes,
    rhythmMode,
    includePreStudy,
    extendForStrength
  );

  let studyMinutes = headStudy;
  if (shouldApplyOpenEndedStudyRamp(plan)) {
    const resolvedTension =
      resolveOpenEndedStudyTension(plan) ?? tension ?? null;
    const index = effectiveRampStudyBlockIndex(
      plan,
      nextOpenEndedRampStudyBlockIndex(plan, currentBlock)
    );
    studyMinutes = getOpenEndedRampStudyMinutes(
      index,
      getOpenEndedRampBaselineForPlan(plan),
      getOpenEndedRampStartMinutes(resolvedTension)
    );
  }

  let minutesUntilBreak = studyMinutes;
  if (currentBlock?.type === "study") {
    minutesUntilBreak = Math.max(1, Math.ceil(remainingSeconds / 60));
  } else if (currentBlock?.type === "reward") {
    if (
      isTensionBonusBlockId(currentBlock.id) &&
      shouldIncludeTensionBonus(plan)
    ) {
      minutesUntilBreak = studyMinutes;
    } else {
      minutesUntilBreak = 0;
    }
  } else if (
    shouldIncludeTensionBonus(plan) ||
    (includePreStudy && !currentBlock)
  ) {
    minutesUntilBreak = studyMinutes;
  }

  return { studyMinutes, rewardMinutes, minutesUntilBreak };
}

/** ロードマップ上部のコーチ文言（テンション基準） */
export function buildRoadmapCoachMessage(
  tension: StudyTension | null | undefined,
  studyMinutes: number,
  rewardMinutes: number,
  minutesUntilBreak: number
): string[] {
  const locale = getI18nLocale();
  const rhythmLine =
    rewardMinutes > 0
      ? translate(
          "coach.studyThenBreak",
          { study: studyMinutes, reward: rewardMinutes },
          locale
        )
      : studyMinutes > 0
        ? translate("coach.studyOnly", { study: studyMinutes }, locale)
        : "";
  const breakLine =
    minutesUntilBreak > 0
      ? translate("coach.untilBreak", { minutes: minutesUntilBreak }, locale)
      : "";

  if (!tension || tension === "normal") {
    return [
      translate("coach.balance", undefined, locale),
      rhythmLine,
      breakLine,
    ].filter(Boolean);
  }

  if (tension === "motivated") {
    return [
      translate("coach.deepFocus", undefined, locale),
      rhythmLine,
      breakLine,
    ].filter(Boolean);
  }

  if (tension === "very_averse" || tension === "averse") {
    return [
      translate("coach.ownPace", undefined, locale),
      rhythmLine,
      breakLine,
    ].filter(Boolean);
  }

  return [rhythmLine, breakLine].filter(Boolean);
}

/** @deprecated 先に休むルートへ移行。restFirstPath.ts を使用 */
export function buildAverseHeadCoachLines(): string[] {
  return [];
}

/** @deprecated buildRestFirstSpecialFreeTimeCoachLines を使用 */
export function buildAverseSpecialFreeTimeScreenCoachLines(
  _tension: StudyTension | null | undefined,
  bonusMinutes?: number
): string[] {
  if (!bonusMinutes || bonusMinutes <= 0) return [];
  return [
    "今日は先に休むことにしました。",
    `まず${bonusMinutes}分自由時間にします。`,
    "その後に勉強のことを考えましょう。",
  ];
}

/** @deprecated isRestFirstSpecialFreeTimeBlock を使用 */
export function isAverseHeadFreeTimeBlock(): boolean {
  return false;
}
