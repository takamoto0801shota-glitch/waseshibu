import { prepareInitialRoadmapSteps } from "./preparePlanRoadmap";
import { createNextStudyBlock } from "./sessionSchedule";
import { alignPlanFromRoadmapSteps } from "./scheduleTotals";
import { isUndecidedStudyBlock } from "./todaySubjects";
import { DailyPlan, ScheduleBlock, UserProfile } from "./types";

export function syncPlanAndBlockForTodaySubjects(input: {
  plan: DailyPlan;
  profile: UserProfile;
  todaySubjectIds: string[];
  subjectsDeferred: boolean;
  currentBlock: ScheduleBlock | null;
  remainingSeconds: number;
  isRunning: boolean;
}): {
  plan: DailyPlan;
  currentBlock: ScheduleBlock | null;
  remainingSeconds: number;
} {
  const {
    plan,
    profile,
    todaySubjectIds,
    subjectsDeferred,
    currentBlock,
    remainingSeconds,
    isRunning,
  } = input;

  const planInput = { ...plan, todaySubjectIds, subjectsDeferred };
  const steps = prepareInitialRoadmapSteps(
    profile,
    planInput,
    todaySubjectIds,
    currentBlock
  );
  const nextPlan = alignPlanFromRoadmapSteps(
    { ...planInput, roadmapSteps: steps },
    steps
  );

  if (
    !currentBlock ||
    currentBlock.type !== "study" ||
    !isUndecidedStudyBlock(currentBlock) ||
    todaySubjectIds.length === 0
  ) {
    return { plan: nextPlan, currentBlock, remainingSeconds };
  }

  const resolved = createNextStudyBlock(nextPlan, profile, todaySubjectIds);
  if (!resolved) {
    return { plan: nextPlan, currentBlock, remainingSeconds };
  }

  const subjectName = resolved.label.replace(/\s+\d+分\s*$/, "").trim();
  const nextBlock: ScheduleBlock = {
    ...resolved,
    durationMinutes: currentBlock.durationMinutes,
    endMinute: currentBlock.startMinute + currentBlock.durationMinutes,
    label: `${subjectName} ${currentBlock.durationMinutes}分`,
  };

  return {
    plan: nextPlan,
    currentBlock: nextBlock,
    remainingSeconds: isRunning
      ? remainingSeconds
      : currentBlock.durationMinutes * 60,
  };
}
