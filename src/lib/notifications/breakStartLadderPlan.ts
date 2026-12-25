/**
 * 勉強中休憩の開始前ラダー（時刻のみ予約・お迎えと分離）。
 *
 * - 旧5分枠 → 常に T−3:30 + backup（短休憩でも同じ）
 * - 3分枠（本命・soft）→ 出さない
 * - 30秒枠・ちょうど → 予約ラダーと同じオフセット
 */
import { LADDER_SHORT_5MIN_OFFSET_MS } from "./leadWarningTiming";
import {
  listSchedulableLadderFiresByOffsetResolver,
  type StudyStartLadderStepDef,
} from "./studyStartLadderPlan";

function resolveBreakLadderOffsetMs(def: StudyStartLadderStepDef): number | null {
  if (def.slot === "3min") return null;
  if (def.slot === "5min") return LADDER_SHORT_5MIN_OFFSET_MS;
  return def.offsetMs;
}

/** 休憩自由時間用の予約可能段（お迎え plan とは別） */
export function listSchedulableBreakLadderFires(
  eventAt: number,
  options?: { now?: number; catchUpAt?: number }
) {
  return listSchedulableLadderFiresByOffsetResolver(
    eventAt,
    resolveBreakLadderOffsetMs,
    options
  );
}