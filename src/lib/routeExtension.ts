import { getRemainingStudyMinutes } from "./planGenerator";
import { buildStudyBlock } from "./rhythmCoach";
import { pickStudySubjectForBlock } from "./studySubjectAssign";
import { DailyPlan, ScheduleBlock, UserProfile } from "./types";

/** ルート完了後に提案する追加勉強時間 */
export const ROUTE_EXTENSION_MINUTES = 20;

/** 「10分休憩の後に」の休憩時間 */
export const BREAK_BEFORE_EXTENSION_MINUTES = 10;

function roundToFive(value: number): number {
  return Math.max(0, Math.round(value / 5) * 5);
}

/**
 * ルート完了後の追加分は勉強のみ（フリー時間は増やさない）。
 * 今日のルートと延長分がごちゃつかないようにする。
 */
export function extendDailyPlan(
  plan: DailyPlan,
  additionalStudyMinutes: number = ROUTE_EXTENSION_MINUTES
): DailyPlan {
  const studyMinutes = roundToFive(additionalStudyMinutes);
  if (studyMinutes <= 0) return plan;

  return {
    ...plan,
    targetStudyMinutes: plan.targetStudyMinutes + studyMinutes,
    roadmapSteps: undefined,
    coachMessage: undefined,
  };
}

/** 完了画面から直行する追加勉強ブロック（ロードマップ・フリー挟みなし） */
export function createExtensionStudyBlock(
  plan: DailyPlan,
  profile: UserProfile,
  todaySubjectIds: string[],
  additionalStudyMinutes: number = ROUTE_EXTENSION_MINUTES
): ScheduleBlock | null {
  const remaining = getRemainingStudyMinutes(plan);
  const duration = Math.min(
    roundToFive(additionalStudyMinutes),
    remaining
  );
  if (duration <= 0) return null;

  const activeIds = plan.todaySubjectIds ?? todaySubjectIds;
  const completedStudies = plan.log.filter(
    (entry) => entry.type === "study"
  ).length;
  const subject = pickStudySubjectForBlock(
    profile,
    activeIds,
    [duration],
    completedStudies,
    plan.sessionCount
  );

  return buildStudyBlock(subject, duration, plan.sessionCount, false);
}
