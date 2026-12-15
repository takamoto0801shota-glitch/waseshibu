import { isPlanComplete, normalizeDailyPlan } from "./planGenerator";
import { isOpenEndedPlan } from "./openEndedPlan";
import { isV4StudyingPlan } from "./v4Session";
import { remainingScheduleSegments } from "./roadmapReorder";
import { DailyPlan, RoadmapStep } from "./types";

/** ロードマップ上で「完了」が現在地、または残ステップがない */
export function isRoadmapAtGoal(steps: RoadmapStep[] | undefined): boolean {
  if (!steps?.length) return false;
  const goal = steps.find((step) => step.type === "goal");
  if (!goal) return false;
  if (goal.status === "current") return true;
  const open = steps.filter(
    (step) => step.type !== "goal" && step.status !== "done"
  );
  return open.length === 0;
}

/** 今日のルートが終わったか（プラン消化 or ロードマップ完了 or 残りブロックなし） */
export function isRouteFinished(plan: DailyPlan): boolean {
  if (plan.pendingStudySetup) return false;
  if (isV4StudyingPlan(plan)) return false;
  if (plan.v4Finished) return true;
  if (plan.openEndedFinished) return true;
  if (isOpenEndedPlan(plan)) return false;

  const normalized = normalizeDailyPlan(plan);

  if (isPlanComplete(normalized)) return true;
  if (isRoadmapAtGoal(normalized.roadmapSteps)) return true;

  const remaining = remainingScheduleSegments(normalized);
  if (remaining.length === 0) {
    const started =
      normalized.log.length > 0 ||
      normalized.studyDoneMinutes > 0 ||
      normalized.rewardDoneMinutes > 0;
    return started;
  }

  return false;
}
