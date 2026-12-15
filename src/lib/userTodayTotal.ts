import { CloudAppState, DailyPlan } from "./types";

/** ホーム「今日の時間」表示用。プラン合計・ロードマップ編集では更新しない */
export function resolveUserSelectedTodayTotal(state: {
  userSelectedTodayTotalMinutes?: number;
  todayMinutes: number;
  plan?: DailyPlan | null;
}): number {
  if ((state.userSelectedTodayTotalMinutes ?? 0) > 0) {
    return state.userSelectedTodayTotalMinutes!;
  }
  const fromPlan = state.plan?.userSelectedTotalMinutes;
  if (fromPlan != null && fromPlan > 0) return fromPlan;
  return state.todayMinutes;
}

export function withUserSelectedTodayTotal(
  totalMinutes: number,
  state: Pick<CloudAppState, "userSelectedTodayTotalMinutes" | "todayMinutes">
): Pick<CloudAppState, "userSelectedTodayTotalMinutes" | "todayMinutes"> {
  return {
    todayMinutes: totalMinutes,
    userSelectedTodayTotalMinutes: totalMinutes,
  };
}
