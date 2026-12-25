/**
 * 通知「送信前準備」の単一方針（丁寧な先取り予約）。
 *
 * 流れ:
 * 1. 休憩／お迎え開始直後に購読確保＋全段 schedule
 * 2. 必須段が揃うまで短い間隔で再試行
 * 3. 揃ったあとも間伐で検証。次の本命が近いときは再 upsert（欠報防止）
 * 4. poller は fire_at で送るだけ
 */
import {
  EVENT_END_BACKUP_MS,
  LADDER_CATCH_UP_JOIN_MS,
} from "./leadWarningTiming";
import { listSchedulableBreakLadderFires } from "./breakStartLadderPlan";
import { listSchedulableStudyStartLadderFires } from "./studyStartLadderPlan";

/** 未準備のうちの再試行間隔 */
export const LADDER_PREPARE_RETRY_MS = 1_500;
/** 可能なら最初の本命よりこの余裕をもって準備完了したい */
export const LADDER_PREPARE_LEAD_MS = 30_000;
/** 準備完了後の通常ギャップフィル */
export const LADDER_PREPARE_GAP_FILL_MS = 20_000;
/**
 * 次の本命までこの以内なら「直前再確認」モード。
 * short-circuit を避けて再 upsert し、欠報を潰す。
 */
export const LADDER_PREPARE_PREFIRE_WINDOW_MS = 90_000;
/** 直前再確認モードの再試行間隔 */
export const LADDER_PREPARE_PREFIRE_RETRY_MS = 8_000;

export type LadderPreparePhase = "preparing" | "ready" | "reinforce" | "stop";

/**
 * これから送るラダーのうち、最も早い本命 fire_at。
 * 予約が空（全部乗り遅れて窓外）なら null。
 */
export function resolveFirstLadderFireAt(
  endsAt: number,
  options?: { shortFreeTime?: boolean; now?: number }
): number | null {
  const fires = listSchedulableStudyStartLadderFires(endsAt, options);
  if (fires.length === 0) return null;
  let min = Number.POSITIVE_INFINITY;
  for (const row of fires) {
    min = Math.min(min, row.fires.primary);
  }
  return Number.isFinite(min) ? min : null;
}

/**
 * まだ来ていない（またはいまの）本命のうち最も近いもの。
 * 直前再確認の判定に使う。
 *
 * intendedAt（定時）基準。過去段の catch-up primary(now+1) を next にすると
 * reinforce が毎秒回り、後段の fire_at を滑らせて欠報する（短縮ラダーで顕著）。
 */
export function resolveNextLadderFireAt(
  endsAt: number,
  options?: { shortFreeTime?: boolean; now?: number }
): number | null {
  const now = options?.now ?? Date.now();
  const fires = listSchedulableStudyStartLadderFires(endsAt, options);
  let next = Number.POSITIVE_INFINITY;
  for (const row of fires) {
    // わずかに過ぎた定時本命だけ「直前」扱い（late-join／初回 catch-up）
    if (row.intendedAt >= now - 5_000) {
      next = Math.min(next, row.fires.primary);
    }
  }
  return Number.isFinite(next) ? next : null;
}

/** 休憩自由時間ラダー用（3分枠なし・5分枠は T−3:30 固定） */
export function resolveFirstBreakLadderFireAt(
  endsAt: number,
  options?: { now?: number; catchUpAt?: number }
): number | null {
  const fires = listSchedulableBreakLadderFires(endsAt, options);
  if (fires.length === 0) return null;
  let min = Number.POSITIVE_INFINITY;
  for (const row of fires) {
    min = Math.min(min, row.fires.primary);
  }
  return Number.isFinite(min) ? min : null;
}

export function resolveNextBreakLadderFireAt(
  endsAt: number,
  options?: { now?: number; catchUpAt?: number }
): number | null {
  const now = options?.now ?? Date.now();
  const fires = listSchedulableBreakLadderFires(endsAt, options);
  let next = Number.POSITIVE_INFINITY;
  for (const row of fires) {
    if (row.intendedAt >= now - 5_000) {
      next = Math.min(next, row.fires.primary);
    }
  }
  return Number.isFinite(next) ? next : null;
}

/**
 * 準備フェーズ。
 * - preparing: 必須スロット（本命/backup）または危機先取りが未そろえ
 * - ready: 必須そろい → 以降は再 upsert しない（reinforce/gap-fill 廃止）
 *   soft / soft_backup 欠だけでは ready を妨げない（予約自体は schedule 側で試行）
 * - reinforce: 互換のため型に残すが、完了後は ready のみ返す
 * - stop: endsAt の配信窓も終わった
 */
export function resolveLadderPreparePhase(input: {
  requiredReady: boolean;
  /** 観測用。ready 判定には使わない（soft 必須化しない） */
  softIncomplete: boolean;
  /** 危機本命+backup の先取りが未完了なら preparing のまま */
  crisisIncomplete?: boolean;
  firstFireAt: number | null;
  nextFireAt?: number | null;
  endsAt?: number | null;
  now?: number;
}): LadderPreparePhase {
  const now = input.now ?? Date.now();
  if (
    input.endsAt != null &&
    Number.isFinite(input.endsAt) &&
    now > input.endsAt + EVENT_END_BACKUP_MS + LADDER_CATCH_UP_JOIN_MS
  ) {
    return "stop";
  }

  if (!input.requiredReady || input.crisisIncomplete === true) {
    return "preparing";
  }

  // 必須完了後は定刻まで待つ（soft 欠で preparing に戻さない）
  return "ready";
}

/**
 * 次の prepare tick までの待ち。stop / ready のときは -1（ループ停止）。
 */
export function resolveLadderPrepareDelayMs(
  phase: LadderPreparePhase,
  firstFireAt: number | null,
  now = Date.now(),
  nextFireAt: number | null = firstFireAt
): number {
  if (phase === "stop" || phase === "ready") return -1;
  // reinforce は現行フェーズでは返さないが、互換で preparing と同様に扱う
  if (phase === "reinforce") {
    const next = nextFireAt ?? firstFireAt;
    if (next != null && next > now) {
      return Math.max(
        1_000,
        Math.min(LADDER_PREPARE_PREFIRE_RETRY_MS, next - now)
      );
    }
    return LADDER_PREPARE_PREFIRE_RETRY_MS;
  }

  // preparing
  const minRetry = 400;
  const next = nextFireAt ?? firstFireAt;
  // 本命時刻を過ぎているのに未準備 → 直ちに再 upsert（キャッチアップ即送）
  if (next != null && next <= now) {
    return minRetry;
  }
  if (firstFireAt != null) {
    const untilFirst = firstFireAt - now;
    if (untilFirst > 0 && untilFirst < LADDER_PREPARE_LEAD_MS) {
      return Math.max(minRetry, Math.min(LADDER_PREPARE_RETRY_MS, untilFirst));
    }
  }
  return LADDER_PREPARE_RETRY_MS;
}

/** テスト／ログ用: 準備期限（理想は firstFire − lead） */
export function resolveLadderPrepareDeadlineMs(
  firstFireAt: number | null
): number | null {
  if (firstFireAt == null) return null;
  return firstFireAt - LADDER_PREPARE_LEAD_MS;
}

/**
 * preparing 中だけ short-circuit を避けて再 upsert する。
 * ready / stop では force しない（成功後の定期再予約を止める）。
 * endsAt 変更などの明示 forceRewrite は呼び出し側オプションで行う。
 */
export function shouldForceLadderRewrite(phase: LadderPreparePhase): boolean {
  return phase === "preparing";
}
