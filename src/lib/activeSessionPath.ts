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

/** 進行中の休憩を再開する画面。勉強セッション画面は廃止したので戻さない。 */
export function resolveActiveSessionPath(
  state: SessionLike
): "/session" | "/break" | null {
  if (isLiveStudyingSession(state) || state.isStudying) {
    return null;
  }

  if (state.freeTimeAwaitingContinue) {
    if (state.freeTimeContinueMode === "resume-study") {
      return null;
    }
    return "/break";
  }

  if (isLiveFreeTimeTimer(state)) {
    return "/break";
  }

  if (
    state.currentBlock?.type === "reward" &&
    (state.restFirstSpecialFreeTimeOnly ||
      state.restFirstExtensionActive ||
      state.restFirstPath)
  ) {
    return "/break";
  }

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
 * ホーム等に居て進行中の休憩があるとき、戻すべきパス。
 * 勉強セッション画面は廃止したので /session へは戻さない。
 * タイマー表示中の /break や初回 /study セットアップはそのまま。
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

  if (isFreeTimeTimerPath(pathname)) return null;

  return target;
}

/** 画面上に勉強/休憩タイマーが出ている想定のパス */
export function isSessionTimerDisplayPath(pathname: string): boolean {
  return isFreeTimeTimerPath(pathname);
}
