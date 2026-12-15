/**
 * 勉強開始前ラダーの壁時計オフセット（終了／開始 = T）。
 *
 * - 5分枠本命: T−5:00（backup +7s）
 * - 3分枠: T−3:30（soft 本命相対 +7s）
 * - 1分半枠: T−1:30（soft 本命相対 +7s・同文）
 * - 旧30秒枠: T−1:00（kind 名は thirty_seconds 互換）
 * - ちょうど: T（soft +7s。soft_backup/+14s は予約しない）
 *
 * 例外（休憩／お迎えで開始まで < 7分）:
 * - 5分枠文言 → T−3:30
 * - 3分枠文言 → T−2:00
 * - 1分枠なし
 * - T−1:00・ちょうどは通常どおり
 */

/** 「5分枠」本命 = T−5:00 */
export const LADDER_5MIN_OFFSET_MS = 5 * 60_000;
/**
 * 旧短休憩スロット（T−4:00）。現行の <7分コンパクトでは未使用。
 * 定数互換のため残す。
 */
export const LADDER_5MIN_SOFT_OFFSET_MS = 4 * 60_000;
/** 「3分枠」= T−3:30（通常・お迎え） */
export const LADDER_3MIN_OFFSET_MS = 3 * 60_000 + 30_000;
/** 休憩 <7分用の5分枠文言スロット = T−3:30 */
export const LADDER_SHORT_5MIN_OFFSET_MS = 3 * 60_000 + 30_000;
/** 休憩 <7分用の3分枠文言スロット = T−2:00 */
export const LADDER_SHORT_3MIN_OFFSET_MS = 2 * 60_000;
/** 「1分半枠」= T−1:30 */
export const LADDER_1MIN_OFFSET_MS = 60_000 + 30_000;
/** 旧「30秒枠」（kind は thirty_seconds 互換）= T−1:00 */
export const LADDER_30S_OFFSET_MS = 60_000;

/**
 * 再 sync / cancel 直後でも欠報しないための遅延許容。
 * 購読リトライ・画面遷移・ネットワーク遅延で十数秒ずれ得る。
 */
export const LADDER_LATE_JOIN_MS = 30_000;

/**
 * ラダー段の乗り遅れ救済窓（定時を逃しても捨てない上限）。
 * この間は間隔付きキャッチアップ。それより古い段だけスキップ。
 */
export const LADDER_CATCH_UP_JOIN_MS = 2 * 60_000;

/** ラダー各段の欠報 backup（本命の +7s） */
export const LADDER_STEP_BACKUP_OFFSET_MS = 7_000;

/**
 * 同一ユーザーへの通知同士の最短間隔。
 * soft / backup の +7s と揃え、期限遅れの同時撃ちでも本命→次通が潰れないようにする。
 */
export const NOTIFICATION_MIN_GAP_MS = 7_000;

/**
 * M12: schedule upsert の sameFire 許容。
 * 旧 5s だと min-gap/soft(+7s) 付近の滑りで updated_at だけが動き C3 を増幅した。
 * min-gap と揃えて「同じスロット」判定を安定させる（発火定時そのものは変えない）。
 */
export const SCHEDULE_SAME_FIRE_TOLERANCE_MS = NOTIFICATION_MIN_GAP_MS;

/**
 * M9: クライアント配信窓の保持に使う join。
 * prepare stop / catch-up と同じ 2 分（FG 表示の LADDER_LATE_JOIN_MS=30s とは役割が別）。
 */
export const LADDER_DELIVERY_WINDOW_JOIN_MS = LADDER_CATCH_UP_JOIN_MS;

/**
 * M14: studyPickup が一瞬 null になる hydrate / クラウド合流の猶予。
 * 旧 2.5s だと合流が遅い端末で未来お迎えを誤掃きし得た。
 */
export const STUDY_PICKUP_HYDRATE_GRACE_MS = 5_000;

/**
 * soft 既定 = 本命から +7s（ちょうど・3分・1分半）。
 * soft backup = soft から +7s（= 本命 +14s）
 */
export const LADDER_SOFT_OFFSET_MS = LADDER_STEP_BACKUP_OFFSET_MS;
export const LADDER_SOFT_BACKUP_OFFSET_MS = LADDER_STEP_BACKUP_OFFSET_MS * 2;

/** 自由時間・勉強終了の配信窓猶予（ちょうど soft_backup=+14s を超える余裕） */
export const EVENT_END_BACKUP_MS = LADDER_SOFT_BACKUP_OFFSET_MS + 4_000;

/** お迎え開始の配信窓猶予（ちょうど soft_backup まで含む余裕） */
export const STUDY_PICKUP_START_BACKUP_MS = 30_000;

/**
 * この長さ未満ならコンパクトラダー（5分→T−3:30 / 3分→T−2:00 / 1分なし）。
 * 休憩は duration、お迎えは開始までの残り lead で判定する。
 */
export const SHORT_FREE_TIME_LADDER_MAX_MS = 7 * 60_000;

/**
 * コンパクトラダー。true のとき:
 * - 5分枠文言を T−3:30
 * - 3分枠文言を T−2:00
 * - 1分枠は出さない
 * 休憩 duration・お迎え lead の両方で使う。
 */
export function shouldUseShortFreeTimeLadder(
  durationMs: number | null | undefined
): boolean {
  return (
    durationMs != null &&
    Number.isFinite(durationMs) &&
    durationMs > 0 &&
    durationMs < SHORT_FREE_TIME_LADDER_MAX_MS
  );
}

/** @deprecated 名前互換。shouldUseShortFreeTimeLadder を使う */
export function shouldShiftFiveMinuteLadderToThreeSlot(
  durationMs: number | null | undefined
): boolean {
  return shouldUseShortFreeTimeLadder(durationMs);
}

/**
 * イベント本体＋バックアップ＋ late-join がすべて過ぎたか。
 * true のときだけグループ cancel してよい。
 */
export function isPushWindowFullyExpired(
  eventAt: number,
  backupOffsetMs: number,
  now = Date.now(),
  lateJoinMs = LADDER_LATE_JOIN_MS
): boolean {
  return now >= eventAt + backupOffsetMs + lateJoinMs;
}

/**
 * 意図した fireAt を「まだ予約してよい時刻」に丸める。
 * - 未来 → そのまま
 * - 少し過ぎただけ → 約1秒後に即配信
 * - 大きく過ぎた → null（スキップ）
 */
export function resolveSchedulableFireAt(
  intendedAt: number,
  now = Date.now(),
  lateJoinMs = LADDER_LATE_JOIN_MS
): number | null {
  if (intendedAt > now) return intendedAt;
  if (now - intendedAt <= lateJoinMs) return now + 1_000;
  return null;
}

/**
 * 時系列の fireAt 列を、隣同士が最低 minGapMs 空くように後ろへずらす。
 * 入力順（= 元の配列順）を保ったまま返す。時刻どおりならそのまま。
 */
export function spaceAbsoluteFireAts(
  fireAts: readonly number[],
  minGapMs = NOTIFICATION_MIN_GAP_MS
): number[] {
  if (fireAts.length === 0) return [];
  const indexed = fireAts.map((t, i) => ({ t, i }));
  indexed.sort((a, b) => a.t - b.t || a.i - b.i);
  let prev = Number.NEGATIVE_INFINITY;
  const spacedByIndex = new Array<number>(fireAts.length);
  for (const row of indexed) {
    const next = Math.max(row.t, prev + minGapMs);
    spacedByIndex[row.i] = next;
    prev = next;
  }
  return spacedByIndex;
}

/**
 * 直前送信から minGap 未満なら、送ってよい最早時刻を返す。
 * すぐ送ってよいときは null。
 */
export function resolveDeferredFireAtForMinGap(
  lastSentAtMs: number | null | undefined,
  nowMs = Date.now(),
  minGapMs = NOTIFICATION_MIN_GAP_MS
): number | null {
  if (lastSentAtMs == null || !Number.isFinite(lastSentAtMs)) return null;
  const earliest = lastSentAtMs + minGapMs;
  if (nowMs >= earliest) return null;
  return earliest;
}

/**
 * 延長推奨など「1回限り」の通知用。
 * late-join で sent→pending 復活→再送しないよう、未来の時刻だけ予約する。
 */
export function resolveFutureOnlyFireAt(
  intendedAt: number,
  now = Date.now()
): number | null {
  return intendedAt > now ? intendedAt : null;
}

/**
 * 先行警告（「5分枠」＝常に T−5:00）の発火時刻。
 *
 * T−5:00 を過ぎて late-join 窓外ならこの枠は出さない。
 * 短いセッションで圧縮しない。
 */
export function resolveFiveMinuteWarningFireAt(
  eventAt: number,
  now = Date.now()
): number | null {
  return resolveSchedulableFireAt(eventAt - LADDER_5MIN_OFFSET_MS, now);
}

export type LadderStepFires = {
  /** late-join 後の本命発火時刻 */
  primary: number;
  /** 本命の直後 backup（常に primary 相対） */
  backup: number;
  /** soft。withSoft 時のみ */
  soft: number | null;
  /** soft backup（soft + step backup）。soft なしでは出さない */
  softBackup: number | null;
};

/**
 * 本命 + backup（+ 任意 soft 帯）を一括解決する。
 *
 * ルール:
 * - 本命が予約不能なら null（orphan の backup / soft / soft_backup を作らない）
 * - backup は常に **解決後の primary 相対**（既定 +7s）
 * - soft:
 *   - softIntendedAt あり → その絶対時刻を late-join 解決（失敗しても本命は成功扱い）
 *   - なし → 解決後 primary + softOffsetMs（既定 +7s）
 * - soft_backup は常に **解決後 soft 相対 +7s**（= 本命 +14s）
 */
export function resolveLadderStepFires(
  intendedAt: number,
  now = Date.now(),
  opts?: {
    backupOffsetMs?: number;
    withSoft?: boolean;
    /** 絶対時刻 soft。未指定なら本命相対 soft */
    softIntendedAt?: number;
    /** 本命相対 soft のオフセット（既定 +14s） */
    softOffsetMs?: number;
    /** late-join 窓（既定 LADDER_LATE_JOIN_MS） */
    lateJoinMs?: number;
  }
): LadderStepFires | null {
  const lateJoinMs = opts?.lateJoinMs ?? LADDER_LATE_JOIN_MS;
  const primary = resolveSchedulableFireAt(intendedAt, now, lateJoinMs);
  if (primary == null) return null;

  const backupOffset = opts?.backupOffsetMs ?? LADDER_STEP_BACKUP_OFFSET_MS;
  const backup = primary + backupOffset;

  if (!opts?.withSoft) {
    return { primary, backup, soft: null, softBackup: null };
  }

  const softRelative =
    opts.softOffsetMs ?? LADDER_SOFT_OFFSET_MS;
  const soft =
    opts.softIntendedAt != null
      ? resolveSchedulableFireAt(opts.softIntendedAt, now, lateJoinMs)
      : primary + softRelative;

  if (soft == null) {
    return { primary, backup, soft: null, softBackup: null };
  }

  return {
    primary,
    backup,
    soft,
    softBackup: soft + LADDER_STEP_BACKUP_OFFSET_MS,
  };
}

/**
 * 未来専用（late-join なし）の primary + backup。
 * 本命が未来でなければ null（backup 単独も作らない）。
 */
export function resolveFutureOnlyStepFires(
  intendedAt: number,
  now = Date.now(),
  backupOffsetMs = LADDER_STEP_BACKUP_OFFSET_MS
): { primary: number; backup: number } | null {
  const primary = resolveFutureOnlyFireAt(intendedAt, now);
  if (primary == null) return null;
  return { primary, backup: primary + backupOffsetMs };
}
