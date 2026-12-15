import { buildRoadmap } from "./roadmapGenerator";
import {
  sameRoadmapStepIds,
  syncRoadmapStepProgress,
} from "./roadmapReorder";
import { DailyPlan, RoadmapStep, ScheduleBlock, UserProfile } from "./types";

/** メニュー画面と同じ手順でロードマップ steps を組み立てる（表示は別） */
export function prepareInitialRoadmapSteps(
  profile: UserProfile,
  plan: DailyPlan,
  todaySubjectIds: string[],
  currentBlock: ScheduleBlock | null = null
): RoadmapStep[] {
  const baseSteps = buildRoadmap(profile, plan, {
    todaySubjectIds,
    currentBlock,
  });
  const saved = plan.roadmapSteps;
  if (saved?.length && sameRoadmapStepIds(saved, baseSteps)) {
    return syncRoadmapStepProgress(saved, baseSteps, plan);
  }
  return baseSteps;
}

/** サイクル延長後など、プランに最新ロードマップを載せ直す */
export function refreshPlanRoadmapSteps(
  profile: UserProfile,
  plan: DailyPlan,
  todaySubjectIds: string[],
  currentBlock: ScheduleBlock | null = null
): DailyPlan {
  return {
    ...plan,
    roadmapSteps: prepareInitialRoadmapSteps(
      profile,
      plan,
      todaySubjectIds,
      currentBlock
    ),
  };
}
