import { parseRoadmapMinutesInput, clampUserEditedRoadmapMinutes } from "./roadmapEdit";
import { alignPlanFromRoadmapSteps } from "./scheduleTotals";
import { TENSION_BONUS_STEP_ID } from "./tensionBonus";
import { DailyPlan, RoadmapStep, ScheduleBlock } from "./types";

export function formatTensionBonusRewardLabel(minutes: number): string {
  return minutes > 0 ? `フリータイム${minutes}分` : "フリータイム";
}

export function remainingTensionBonusMinutes(plan: DailyPlan): number {
  return Math.max(
    0,
    (plan.tensionBonusMinutes ?? 0) - (plan.tensionBonusDoneMinutes ?? 0)
  );
}

export function resolveTensionBonusMinutes(rawMinutes: number): number {
  return clampUserEditedRoadmapMinutes(rawMinutes);
}

export function patchTensionBonusRoadmapStep(
  steps: RoadmapStep[],
  minutes: number
): RoadmapStep[] {
  return steps.map((step) => {
    if (step.id !== TENSION_BONUS_STEP_ID) return step;
    return {
      ...step,
      minutes,
      label: formatTensionBonusRewardLabel(minutes),
    };
  });
}

/** 特別フリータイム分数をプラン・プラン steps に反映 */
export function applyTensionBonusMinutesToPlan(
  plan: DailyPlan,
  rawMinutes: number
): DailyPlan {
  const minutes = resolveTensionBonusMinutes(rawMinutes);
  let next: DailyPlan = {
    ...plan,
    tensionBonusMinutes: minutes,
  };

  if (next.roadmapSteps?.length) {
    const steps = patchTensionBonusRoadmapStep(next.roadmapSteps, minutes);
    next = alignPlanFromRoadmapSteps(next, steps);
  }

  return next;
}

export function applyTensionBonusMinutesToBlock(
  block: ScheduleBlock,
  minutes: number
): ScheduleBlock {
  return {
    ...block,
    durationMinutes: minutes,
    endMinute: block.startMinute + minutes,
    label: formatTensionBonusRewardLabel(minutes),
  };
}

export function parseTensionBonusMinutesInput(text: string): number | null {
  return parseRoadmapMinutesInput(text);
}
