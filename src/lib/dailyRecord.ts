import { todayStrJST } from "@/lib/dateUtils";
import { isOpenEndedPlan } from "@/lib/openEndedPlan";
import { isRouteFinished } from "@/lib/routeComplete";
import { useAppStore } from "@/store/useAppStore";

/** ルート完了時に今日の記録が未作成なら1件追加（二重登録防止） */
export function recordFinishedRouteIfNeeded(): boolean {
  const state = useAppStore.getState();
  const today = todayStrJST();

  if (state.dailyRecords.some((record) => record.date === today)) {
    return false;
  }
  if (!state.plan || state.routeExtensionSession) {
    return false;
  }
  if (state.plan.v4Finished) {
    return false;
  }
  if (isOpenEndedPlan(state.plan) && !state.plan.openEndedFinished) {
    return false;
  }
  if (!isRouteFinished(state.plan)) {
    return false;
  }

  state.addDailyRecord(
    state.plan.studyDoneMinutes,
    state.plan.rewardDoneMinutes,
    "フリータイム"
  );
  return true;
}
