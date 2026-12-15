import { normalizeMode, optimizeRhythmForBudget } from "./rhythmCoach";
import { DailyPlan, ScheduleBlock, UserProfile } from "./types";

export const V4_DEFAULT_FREE_TIME_MINUTES = 10;

export function isV4StudyingPlan(plan: DailyPlan | null | undefined): boolean {
  return !!plan?.v4Studying && !plan.v4Finished;
}

/** Version4: 勉強中セッション用の最小プラン（自由時間の記録のみ） */
export function createV4SessionPlan(profile: UserProfile): DailyPlan {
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
    v4Studying: true,
    v4Finished: false,
  };
}

export function createV4FreeTimeBlock(minutes: number): ScheduleBlock {
  const safe = Math.max(1, Math.min(600, Math.round(minutes)));
  return {
    id: `v4-free-${Date.now()}`,
    type: "reward",
    label: `フリータイム${safe}分`,
    durationMinutes: safe,
    startMinute: 0,
    endMinute: safe,
  };
}

export function resolveStudyingElapsedSeconds(state: {
  studyingStartedAt: number | null;
  studyingElapsedSeconds: number;
  now?: number;
}): number {
  const now = state.now ?? Date.now();
  const segment = state.studyingStartedAt
    ? Math.max(0, Math.floor((now - state.studyingStartedAt) / 1000))
    : 0;
  return state.studyingElapsedSeconds + segment;
}

/** 宇宙プレビュー用: まだ確定していない「いま動いている区間」のみ */
export function resolveStudyingLiveSegmentSeconds(state: {
  studyingStartedAt: number | null;
  now?: number;
}): number {
  const now = state.now ?? Date.now();
  if (!state.studyingStartedAt) return 0;
  return Math.max(0, Math.floor((now - state.studyingStartedAt) / 1000));
}

export function pauseStudyingElapsedSeconds(state: {
  studyingStartedAt: number | null;
  studyingElapsedSeconds: number;
}): number {
  return resolveStudyingElapsedSeconds(state);
}
