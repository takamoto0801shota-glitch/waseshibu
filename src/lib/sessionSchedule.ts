import { getRemainingStudyMinutes } from "./planGenerator";
import { subjectNameFromStudyLabel } from "./roadmapSubjectNotice";
import { remainingScheduleSegments } from "./roadmapReorder";
import { isTensionBonusBlockId, TENSION_BONUS_STEP_ID } from "./studyTension";
import {
  LIGHT_MODE_PRE_STUDY_REWARD,
  MERGED_REWARD_STEP_ID,
  PlannedSegment,
  shouldIncludePreStudyReward,
  shouldIncludeTensionBonus,
} from "./roadmapPlanner";
import { buildStudyBlock, buildRewardBlock } from "./rhythmCoach";
import { pickStudySubjectForBlock } from "./studySubjectAssign";
import {
  createUndecidedSubjectConfig,
  isSubjectsDeferred as planSubjectsDeferred,
} from "./todaySubjects";
import { DailyPlan, RoadmapStep, ScheduleBlock, SubjectConfig, UserProfile } from "./types";

export type SessionNextPhase = "start" | "study_done" | "reward_done";

function studyRoadmapSteps(plan: DailyPlan): RoadmapStep[] {
  return (plan.roadmapSteps ?? []).filter((step) => step.type === "study");
}

function subjectFromRoadmapStep(
  profile: UserProfile,
  step: RoadmapStep,
  activeIds: string[]
): SubjectConfig | null {
  const name = subjectNameFromStudyLabel(step.label);
  if (!name) return null;
  const allowed = new Set(activeIds);
  return (
    profile.subjects.find(
      (subject) => allowed.has(subject.id) && subject.name === name
    ) ?? null
  );
}

function completedStudyCount(plan: DailyPlan): number {
  return plan.log.filter((entry) => entry.type === "study").length;
}

function studySegments(plan: DailyPlan): PlannedSegment[] {
  return remainingSchedule(plan).filter((segment) => segment.type === "study");
}

function remainingSchedule(plan: DailyPlan): PlannedSegment[] {
  return remainingScheduleSegments(plan);
}

/** 次の勉強ブロックの実際の分数（ロードマップ上限・残り勉強時間で詰める） */
export function resolveNextStudyBlockMinutes(
  plan: DailyPlan,
  roadmapMinutes: number
): number {
  const remaining = getRemainingStudyMinutes(plan);
  if (remaining <= 0) return 0;
  return Math.min(roadmapMinutes, remaining);
}

/** ロードマップと同じ残りスケジュールから次ブロック仕様を取得 */
export function getNextBlockSpec(
  plan: DailyPlan,
  phase: SessionNextPhase
): PlannedSegment | null {
  const segments = remainingSchedule(plan);

  if (phase === "study_done") {
    return segments.find((segment) => segment.type === "reward") ?? null;
  }

  return segments.find((segment) => segment.type === "study") ?? null;
}

export function createTensionBonusRewardBlock(
  plan: DailyPlan
): ScheduleBlock | null {
  if (!shouldIncludeTensionBonus(plan)) return null;
  const minutes =
    (plan.tensionBonusMinutes ?? 0) - (plan.tensionBonusDoneMinutes ?? 0);
  if (minutes <= 0) return null;

  const block = buildRewardBlock(minutes, -1);
  return {
    ...block,
    id: TENSION_BONUS_STEP_ID,
  };
}

export function createPreStudyRewardBlock(plan: DailyPlan): ScheduleBlock | null {
  if (!shouldIncludePreStudyReward(plan)) return null;
  return buildRewardBlock(LIGHT_MODE_PRE_STUDY_REWARD, plan.sessionCount);
}

function createMergedRewardBlock(blocks: ScheduleBlock[]): ScheduleBlock {
  const totalMinutes = blocks.reduce(
    (sum, block) => sum + block.durationMinutes,
    0
  );
  let tensionPortionMinutes = 0;
  let rewardPortionMinutes = 0;

  for (const block of blocks) {
    if (isTensionBonusBlockId(block.id)) {
      tensionPortionMinutes += block.durationMinutes;
    } else {
      rewardPortionMinutes += block.durationMinutes;
    }
  }

  const base = buildRewardBlock(totalMinutes, -1);
  return {
    ...base,
    id: MERGED_REWARD_STEP_ID,
    durationMinutes: totalMinutes,
    endMinute: totalMinutes,
    tensionPortionMinutes,
    rewardPortionMinutes,
  };
}

export function resolveSessionStartBlock(
  plan: DailyPlan,
  profile: UserProfile,
  todaySubjectIds: string[]
): { block: ScheduleBlock; phase: "study" | "reward" } | null {
  const tensionBlock = createTensionBonusRewardBlock(plan);
  const preStudyBlock = createPreStudyRewardBlock(plan);

  if (tensionBlock) {
    return { block: tensionBlock, phase: "reward" };
  }

  if (preStudyBlock) {
    return { block: preStudyBlock, phase: "reward" };
  }

  const studyBlock = createNextStudyBlock(plan, profile, todaySubjectIds);
  if (studyBlock) {
    return { block: studyBlock, phase: "study" };
  }

  return null;
}

export function createNextStudyBlock(
  plan: DailyPlan,
  profile: UserProfile,
  todaySubjectIds: string[]
): ScheduleBlock | null {
  const spec = getNextBlockSpec(plan, "start");
  if (!spec || spec.type !== "study") return null;

  const activeIds = plan.todaySubjectIds ?? todaySubjectIds;
  const deferred = planSubjectsDeferred(activeIds, !!plan.subjectsDeferred);
  const studyIndex = completedStudyCount(plan);
  const roadmapStep = studyRoadmapSteps(plan)[studyIndex];
  const segments = studySegments(plan);
  const studyMinutes = segments.map((segment) => segment.minutes);

  const subject = deferred
    ? createUndecidedSubjectConfig()
    : ((roadmapStep
          ? subjectFromRoadmapStep(profile, roadmapStep, activeIds)
          : null) ??
        pickStudySubjectForBlock(
          profile,
          activeIds,
          studyMinutes,
          studyIndex,
          plan.sessionCount
        ));

  const roadmapMinutes = roadmapStep?.minutes ?? spec.minutes;
  const minutes = resolveNextStudyBlockMinutes(plan, roadmapMinutes);

  if (minutes <= 0) return null;

  return buildStudyBlock(subject, minutes, plan.sessionCount, false);
}

export function createNextRewardBlock(
  plan: DailyPlan
): ScheduleBlock | null {
  const spec = getNextBlockSpec(plan, "study_done");
  if (!spec || spec.type !== "reward") return null;

  return buildRewardBlock(spec.minutes, plan.sessionCount);
}

/** 次の勉強科目名（ロードマップと同じローテーション） */
export function peekNextStudySubjectName(
  plan: DailyPlan,
  profile: UserProfile,
  todaySubjectIds: string[]
): string | null {
  const spec = getNextBlockSpec(plan, "reward_done");
  if (!spec || spec.type !== "study") return null;

  const activeIds = plan.todaySubjectIds ?? todaySubjectIds;
  const segments = studySegments(plan);
  const studyMinutes = segments.map((segment) => segment.minutes);
  const completedStudies = completedStudyCount(plan);
  const nextIndex = completedStudies;
  if (planSubjectsDeferred(activeIds, !!plan.subjectsDeferred)) return null;
  const roadmapStep = studyRoadmapSteps(plan)[nextIndex];
  const roadmapSubject = roadmapStep
    ? subjectFromRoadmapStep(profile, roadmapStep, activeIds)
    : null;

  return (
    roadmapSubject?.name ??
    pickStudySubjectForBlock(
      profile,
      activeIds,
      studyMinutes,
      nextIndex,
      plan.sessionCount
    ).name
  );
}
