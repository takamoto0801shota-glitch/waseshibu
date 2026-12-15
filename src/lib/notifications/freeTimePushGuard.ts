import {
  EVENT_END_BACKUP_MS,
  LADDER_CATCH_UP_JOIN_MS,
  LADDER_DELIVERY_WINDOW_JOIN_MS,
  isPushWindowFullyExpired,
} from "@/lib/notifications/leadWarningTiming";
import { isLiveFreeTimeTimer } from "@/lib/sessionSnapshot";
import type { CloudAppState } from "@/lib/types";

/**
 * 自由時間 Push のキャンセルタイミング（単一真実）。
 *
 * | タイミング | FTラダー | 危機 | 備考 |
 * |---|---|---|---|
 * | ホーム戻り（救済窓より先） | 即破棄 | 即破棄 | 未来お迎えラダーは残してよい |
 * | ホーム戻り（救済窓以内／配信窓） | 残す | 即破棄可 | 30s/ちょうど欠報防止 |
 * | 勉強開始（救済窓より先） | 即破棄 | 即破棄 | |
 * | 勉強開始（救済窓以内／配信窓） | 残す | 即破棄可 | 同上 |
 * | 先に進む（endsAt が救済窓より先） | 即破棄 | 残す→完了待ちで張り直し | |
 * | 先に進む（endsAt まで救済窓以内） | 残す | 定時基準 | 30s/ちょうど欠報防止 |
 * | 定時終了〜配信窓 | 残す | 完了待ちで張る | end/backup 欠報防止 |
 * | 配信窓後 / 完了待ちラダー掃除 / left-free-time | 破棄 | 残す | 危機 wipe しない |
 * | 延長開始 | 旧破棄→新ラダー | 旧破棄（2回目〜延長危機） | |
 * | 画面離脱のみ（ライブ中） | 残す | - | Instagram 等でも呼び戻す |
 */

/**
 * タイマー終了前に「先に進む」したか（ラダー即破棄してよいか）。
 *
 * 救済窓（LADDER_CATCH_UP_JOIN_MS=2分）より先なら即破棄。
 * 窓以内なら破棄しない → 旧30秒枠（T−1:00）／ちょうど（T）とその soft を定時配信する。
 */
export function shouldCancelLadderOnEarlyProceed(
  endsAt: number | null | undefined,
  now = Date.now()
): boolean {
  return (
    endsAt != null &&
    Number.isFinite(endsAt) &&
    endsAt > now + LADDER_CATCH_UP_JOIN_MS
  );
}

/**
 * 終了間際〜配信窓では FT ラダーを残す（ホーム／勉強開始／先に進むの誤掃き防止）。
 * endsAt 不明・救済窓より前・配信窓終了後は false。
 */
export function shouldKeepFreeTimeLadderNearEnd(
  endsAt: number | null | undefined,
  now = Date.now()
): boolean {
  if (endsAt == null || !Number.isFinite(endsAt)) return false;
  if (shouldCancelLadderOnEarlyProceed(endsAt, now)) return false;
  return !isPushWindowFullyExpired(
    endsAt,
    EVENT_END_BACKUP_MS,
    now,
    LADDER_DELIVERY_WINDOW_JOIN_MS
  );
}

/** cancel reason が「終了間際ならラダー残し」対象か */
export function shouldPreserveFreeTimeLadderOnCancelReason(
  reason: string
): boolean {
  const r = reason.endsWith("-sweep")
    ? reason.slice(0, -"-sweep".length)
    : reason;
  return (
    r === "intentional-home" ||
    r === "on-home-path" ||
    r === "start-studying" ||
    r === "start-studying-from-pickup" ||
    r === "start-study-clear-ft" ||
    r === "continue-studying" ||
    r === "continue-study-timer-done" ||
    r === "early-proceed-clear-ladder"
  );
}

/**
 * 自由時間 Push のセッション世代。
 * 新しい休憩 kick のたびに上げ、それより前に始まった cancel を無効化する。
 * （ホーム戻り cancel の非同期完了が、新規休憩のラダーを後から消す欠報を防ぐ）
 *
 * 注意: 同一 endsAt の prepare 再試行では claim しないこと。
 * claim のたびに in-flight の intentional-home / start-studying cancel が
 * 「stale」扱いになり、破棄できず再予約＝溜め込みになる。
 */
let freeTimePushSessionId = 0;

/**
 * intentional-home 後の再 schedule 抑止（H9）。
 * 8s 窓切れ／ナビ失敗でも、新しい claim（延長・再開）までラダーを復活させない。
 */
let freeTimeHomeDiscardSticky = false;
const FT_HOME_DISCARD_STICKY_KEY = "astrofocus:ft-home-discard-sticky-v1";

function persistHomeDiscardSticky(active: boolean): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    if (active) sessionStorage.setItem(FT_HOME_DISCARD_STICKY_KEY, "1");
    else sessionStorage.removeItem(FT_HOME_DISCARD_STICKY_KEY);
  } catch {
    /* ignore */
  }
}

function hydrateHomeDiscardSticky(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    if (sessionStorage.getItem(FT_HOME_DISCARD_STICKY_KEY) === "1") {
      freeTimeHomeDiscardSticky = true;
    }
  } catch {
    /* ignore */
  }
}

hydrateHomeDiscardSticky();

export function getFreeTimePushSessionId(): number {
  return freeTimePushSessionId;
}

/** ホーム破棄 sticky を立てる（intentional-home cancel 成功時） */
export function markFreeTimeHomeDiscardSticky(): void {
  freeTimeHomeDiscardSticky = true;
  persistHomeDiscardSticky(true);
}

export function clearFreeTimeHomeDiscardSticky(): void {
  freeTimeHomeDiscardSticky = false;
  persistHomeDiscardSticky(false);
}

export function isFreeTimeHomeDiscardSticky(): boolean {
  return freeTimeHomeDiscardSticky;
}

/** 新しいライブ休憩 Push を主張する。in-flight cancel は適用時に abort される。 */
export function claimFreeTimePushSession(): number {
  freeTimePushSessionId += 1;
  // 明示の新セッション開始 → ホーム破棄 sticky を解除して再予約を許可
  clearFreeTimeHomeDiscardSticky();
  return freeTimePushSessionId;
}

/**
 * ライブ休憩中でも cancel を許す reason（ストアがタイマーを捨てる明示操作）。
 * intentional-home は別扱い（窓がまだ開いているときだけ）。
 * これらは危機も wipe する（shouldWipeCrisis）。
 */
const EXPLICIT_END_WHILE_LIVE = new Set([
  "start-studying",
  "start-studying-from-pickup",
  "start-study-clear-ft",
  "continue-studying",
  "continue-study-timer-done",
]);

/**
 * ユーザー意思でラダーだけ即破棄（危機は残す）。
 * early-proceed はライブ中も通す。完了待ち／配信窓後はライブ延長中は保護。
 */
const USER_INTENT_LADDER_DISCARD = new Set([
  "early-proceed-clear-ladder",
  "awaiting-continue-no-delivery-window",
  "end-grace-elapsed",
  "post-end-delivery-window",
  "window-fully-expired",
]);

function normalizeCancelReason(reason: string): string {
  // post-cancel sweep は `${reason}-sweep`
  return reason.endsWith("-sweep") ? reason.slice(0, -"-sweep".length) : reason;
}

/** 溜め込み禁止: 即時破棄 reason（session レースより優先） */
export function isImmediateDiscardFreeTimeReason(reason: string): boolean {
  const r = normalizeCancelReason(reason);
  return r === "intentional-home" || EXPLICIT_END_WHILE_LIVE.has(r);
}

/** ラダー即破棄（危機は wipe しない）。ライブ中でも cancel を通す */
export function isUserIntentLadderDiscardReason(reason: string): boolean {
  return USER_INTENT_LADDER_DISCARD.has(normalizeCancelReason(reason));
}

/**
 * FT cancel と同時に危機も捨てる reason（完了待ち維持系は含めない）。
 *
 * 仕様表:
 * - ホーム／勉強開始 → 危機破棄
 * - 先に進む／完了待ちラダー掃除／配信窓後 → 危機は残す
 * - left-free-time / window-fully-expired はラダー掃除であり危機 wipe しない（C7）
 */
export function shouldWipeCrisisOnFreeTimeCancel(reason: string): boolean {
  const r = normalizeCancelReason(reason);
  // 完了待ち・早期先に進む・離脱後のラダー掃除 → 危機は残す
  if (
    r === "early-proceed-clear-ladder" ||
    r === "awaiting-continue-no-delivery-window" ||
    r === "end-grace-elapsed" ||
    r === "post-end-delivery-window" ||
    r === "left-free-time" ||
    r === "window-fully-expired"
  ) {
    return false;
  }
  if (isImmediateDiscardFreeTimeReason(r)) return true;
  return r === "on-home-path" || r === "orphan-reconcile-no-live-ft";
}

export type FreeTimePushGuardOptions = {
  force?: boolean;
  reason?: string;
  /** 適用時点でホーム窓がまだ有効か（テスト注入可） */
  intentionalHomeAllowed?: boolean;
  /** cancel 開始時点の session id（省略時は世代チェックしない） */
  sessionAtStart?: number;
};

/**
 * 自由時間 Push を消してよいか（消してはいけない → true）。
 *
 * 不変条件:
 * 1. ライブ休憩中はデフォルト保護
 * 2. force でも「知らない reason」では消さない
 * 3. intentional-home / 勉強開始 / 先に進む等は即時破棄
 * 4. それ以外の stale cancel（新休憩 claim 後）は拒否
 */
export function shouldProtectLiveFreeTimePush(
  state: Pick<
    CloudAppState,
    | "currentBlock"
    | "timerEndsAt"
    | "isRunning"
    | "remainingSeconds"
    | "freeTimeAwaitingContinue"
  >,
  options?: FreeTimePushGuardOptions
): boolean {
  if (state.freeTimeAwaitingContinue) return false;
  if (!isLiveFreeTimeTimer(state)) return false;

  if (!options?.force) return true;

  const reason = normalizeCancelReason(options.reason ?? "");

  // 即時破棄は prepare claim による session ずれより優先（溜め込み禁止）
  if (reason === "intentional-home") {
    // 窓が閉じている = 新セッション開始で clear 済み → 古いホーム cancel
    return options.intentionalHomeAllowed !== true;
  }
  if (EXPLICIT_END_WHILE_LIVE.has(reason)) {
    return false;
  }
  // 完了待ち／配信窓後のラダー掃除: ライブ延長中は常に保護（同一 session でも）。
  // end-grace 等が claim 後に発火すると session が一致して wipe→再予約なし欠報になる。
  // early-proceed のみライブ中でも通す（タイマー中の「先に進む」）。
  if (USER_INTENT_LADDER_DISCARD.has(reason)) {
    if (reason !== "early-proceed-clear-ladder") {
      return true;
    }
    if (
      options?.sessionAtStart != null &&
      options.sessionAtStart !== freeTimePushSessionId
    ) {
      return true;
    }
    return false;
  }

  // 未知 reason の force: 新しい schedule claim 後の stale cancel は拒否
  if (
    options?.sessionAtStart != null &&
    options.sessionAtStart !== freeTimePushSessionId
  ) {
    return true;
  }

  // force でも未知 reason / 掃除系はライブ中は拒否
  return true;
}
