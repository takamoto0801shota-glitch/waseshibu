import { normalizeMode, optimizeRhythmForBudget } from "./rhythmCoach";
import { isTensionBonusBlockId, TENSION_BONUS_STEP_ID } from "./tensionBonus";
import { shouldIncludeTensionBonus } from "./roadmapPlanner";
import { DailyPlan, ScheduleBlock, UserProfile } from "./types";

/** とりあえず休憩（時間指定なし）の初期分数 */
export const REST_FIRST_OPEN_DEFAULT_MINUTES = 10;

/** 先に休むルート専用の最小プラン（特別フリータイムのみ） */
export function createRestFirstPlan(
  profile: UserProfile,
  bonusMinutes: number
): DailyPlan {
  const mode = normalizeMode(profile.mode);
  const rhythm = optimizeRhythmForBudget(mode, 0, 0);

  return {
    mode,
    targetStudyMinutes: 0,
    targetRewardMinutes: 0,
    rhythm,
    rhythmScheduleMode: mode,
    log: [],
    studyDoneMinutes: 0,
    rewardDoneMinutes: 0,
    sessionCount: 0,
    tensionBonusMinutes: bonusMinutes,
    tensionBonusDoneMinutes: 0,
    pendingStudySetup: true,
  };
}

/** 先に休むルートの特別フリータイム画面か */
export function isRestFirstSpecialFreeTimeBlock(
  plan: DailyPlan,
  block: ScheduleBlock,
  restFirstPath: boolean
): boolean {
  if (!restFirstPath) return false;
  if (block.type !== "reward") return false;
  if (!isTensionBonusBlockId(block.id)) return false;
  if (plan.log.some((entry) => entry.type === "study")) return false;
  if (!shouldIncludeTensionBonus(plan)) return false;
  return plan.log.filter((entry) => entry.type === "reward").length === 0;
}

/** 勉強セットアップ後も、完了済みの特別フリータイムをプランへ引き継ぐ */
export function mergeRestFirstBonusIntoPlan(
  plan: DailyPlan,
  source: DailyPlan | null
): DailyPlan {
  if (!source) return plan;
  const done = source.tensionBonusDoneMinutes ?? 0;
  if (done <= 0) return plan;

  const bonusLog = source.log.filter(
    (entry) => entry.type === "reward" && entry.id === TENSION_BONUS_STEP_ID
  );

  return {
    ...plan,
    tensionBonusMinutes: source.tensionBonusMinutes ?? done,
    tensionBonusDoneMinutes: done,
    log: [...bonusLog, ...plan.log],
    pendingStudySetup: false,
  };
}
