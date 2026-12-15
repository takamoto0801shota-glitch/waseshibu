import {
  shouldIncludePreStudyReward,
  shouldIncludeTensionBonus,
} from "./roadmapPlanner";
import { isTensionBonusBlockId } from "./tensionBonus";
import { DailyPlan, RoadmapStep, ScheduleBlock } from "./types";

function findRhythmStudyStep(
  steps: RoadmapStep[],
  _currentBlock: ScheduleBlock | null
): RoadmapStep | null {
  const currentStudy = steps.find(
    (step) => step.status === "current" && step.type === "study"
  );
  if (currentStudy) return currentStudy;

  return (
    steps.find((step) => step.type === "study" && step.status !== "done") ??
    null
  );
}

function findRhythmRewardStep(
  steps: RoadmapStep[],
  studyStep: RoadmapStep | null
): RoadmapStep | null {
  if (!studyStep) return null;
  const studyIdx = steps.indexOf(studyStep);
  if (studyIdx < 0) return null;

  return (
    steps
      .slice(studyIdx + 1)
      .find(
        (step) =>
          step.type === "reward" &&
          step.status !== "done" &&
          (step.minutes ?? 0) > 0
      ) ?? null
  );
}

/** ロードマップ表示 steps と説明欄の分数を完全一致させる */
export function getRoadmapCoachTimingFromSteps(
  steps: RoadmapStep[],
  plan: DailyPlan,
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number
): {
  studyMinutes: number;
  rewardMinutes: number;
  minutesUntilBreak: number;
} {
  const studyStep = findRhythmStudyStep(steps, currentBlock);
  const rewardStep = findRhythmRewardStep(steps, studyStep);

  const studyMinutes = studyStep?.minutes ?? 0;
  const rewardMinutes = rewardStep?.minutes ?? 0;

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
    (shouldIncludePreStudyReward(plan) && !currentBlock)
  ) {
    minutesUntilBreak = studyMinutes;
  }

  return { studyMinutes, rewardMinutes, minutesUntilBreak };
}
