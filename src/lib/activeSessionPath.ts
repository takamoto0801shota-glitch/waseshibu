import { isCosmosMapPath } from "@/lib/cosmos/paths";
import type { CloudAppState } from "@/lib/types";
import { isFreeTimeTimerPath } from "@/lib/notifications/notificationContext";
import {
  isLiveFreeTimeTimer,
  isLiveStudyingSession,
} from "@/lib/sessionSnapshot";

type SessionLike = Pick<
  CloudAppState,
  | "currentBlock"
  | "isStudying"
  | "studyingStartedAt"
  | "timerEndsAt"
  | "isRunning"
  | "remainingSeconds"
  | "freeTimeAwaitingContinue"
  | "freeTimeContinueMode"
  | "restFirstPath"
  | "restFirstSpecialFreeTimeOnly"
  | "restFirstExtensionActive"
  | "studyPickupAwaitingContinue"
>;

/** 進行中セッションを再開する画面 */
export function resolveActiveSessionPath(
  state: SessionLike
): "/session" | "/break" | null {
  // 経過時間／勉強タイマー稼働中は常に /session（休憩完了待ちの復活より優先）
  if (isLiveStudyingSession(state)) {
    return "/session";
  }

  if (state.freeTimeAwaitingContinue) {
    // 勉強中フリータイムの完了待ちだけ /session。それ以外（先に休む）は /break
    if (state.freeTimeContinueMode === "resume-study" || state.isStudying) {
      return "/session";
    }
    return "/break";
  }

  // 壁時計上まだ生きている休憩タイマーはフラグ欠損でもタイマー画面へ戻す
  if (isLiveFreeTimeTimer(state)) {
    if (
      state.restFirstSpecialFreeTimeOnly ||
      state.restFirstExtensionActive ||
      (state.restFirstPath && !state.isStudying) ||
      !state.isStudying
    ) {
      return "/break";
    }
    return "/session";
  }

  if (
    state.currentBlock?.type === "reward" &&
    (state.restFirstSpecialFreeTimeOnly ||
      state.restFirstExtensionActive ||
      (state.restFirstPath && !state.isStudying))
  ) {
    return "/break";
  }

  if (state.currentBlock) return "/session";
  if (state.isStudying) return "/session";

  // 先に休むセットアップ中（タイマー開始前）も /break に戻す
  if (state.restFirstPath) {
    return "/break";
  }

  return null;
}

const AUTH_OR_SETUP_PATHS = [
  "/login",
  "/auth",
  "/onboarding",
  "/setup-push",
  "/big-bang",
] as const;

/**
 * ホーム等に居て進行中セッションがあるとき、戻すべきパス。
 * タイマー表示中（/session・/break）や初回 /study セットアップはそのまま。
 * 例外: 稼働中の勉強なのに /break に居る場合は /session へ戻す。
 */
export function resolveForcedSessionReturnPath(
  pathname: string,
  state: SessionLike
): "/session" | "/break" | null {
  const target = resolveActiveSessionPath(state);
  if (!target) return null;
  if (pathname.startsWith(target)) return null;
  if (AUTH_OR_SETUP_PATHS.some((p) => pathname.startsWith(p))) return null;

  // お迎え完了画面: タイマーなしの完了待ちは許可。延長タイマー中は /break へ戻す
  if (pathname.startsWith("/pickup-complete")) {
    if (state.currentBlock && state.studyPickupAwaitingContinue) {
      return target;
    }
    return null;
  }

  // 勉強後の次予約画面はセッション復帰で奪わない
  if (pathname.startsWith("/book-next")) return null;

  // 惑星タップの太陽系図は一時閲覧を許可（←戻るで勉強へ復帰）
  if (isCosmosMapPath(pathname)) return null;

  if (pathname.startsWith("/study")) {
    // 動いている時計・休憩ブロック・完了待ちがあるなら /study に留めない
    if (state.currentBlock) return target;
    if (state.freeTimeAwaitingContinue) return target;
    if (isLiveStudyingSession(state)) return target;
    return null;
  }

  // 稼働中の勉強なのに /break に居る → 強制で勉強画面へ戻す
  if (
    target === "/session" &&
    isLiveStudyingSession(state) &&
    pathname.startsWith("/break")
  ) {
    return "/session";
  }

  if (isFreeTimeTimerPath(pathname)) return null;

  return target;
}

/** 画面上に勉強/休憩タイマーが出ている想定のパス */
export function isSessionTimerDisplayPath(pathname: string): boolean {
  return isFreeTimeTimerPath(pathname);
}
