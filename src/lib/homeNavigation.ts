/** ユーザーが明示的にホーム／ドックへ戻る操作をしたあと、強制セッション復帰を一時的に抑制する */

import { emptyAfterTaskRows } from "@/lib/breakAfterTasks";
import { shouldPersistAppData } from "@/lib/guestMode";
import { getCachedAuthUid } from "@/lib/onboardingGate";
import {
  markFreeTimeHomeDiscardSticky,
  shouldKeepFreeTimeLadderNearEnd,
} from "@/lib/notifications/freeTimePushGuard";
import {
  hasFutureStudyPickupBooking,
  isReservationPast,
} from "@/lib/studyPickup";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import { clearStudySplitState } from "@/lib/studySplit/storage";
import { useAppStore } from "@/store/useAppStore";

let allowHomeUntilMs = 0;
/** 完了待ちをユーザーが捨てた時刻。hydrate マージの復活を短時間だけ抑止 */
let continueDismissedAtMs = 0;

/**
 * ホームに戻った瞬間：勉強内容 / この後やる勉強の予定 / カスタム予定表を空にする。
 * ただし予約済み（開始済みで、まだ時刻到来前）の間は内容を残す。
 * カスタム予定表の寿命は勉強内容と揃える（セッション終了では消さない）。
 */
function resetStudyContentOnHomeReturn(): void {
  try {
    const state = useAppStore.getState();
    const reservation = state.studyPickup;
    const bookedWaiting =
      reservation != null &&
      !state.studyPickupAwaitingContinue &&
      !isReservationPast(reservation);
    if (bookedWaiting) return;

    state.setStudyPickupTasks(emptyAfterTaskRows());
    // カスタム予定表も勉強内容と同じクリア条件（ローカル通知のみ。Push 経路は触らない）
    clearStudySplitState();
    void import("@/lib/studySplit/notifications").then(
      ({ cancelStudySplitLocalNotifications }) => {
        void cancelStudySplitLocalNotifications();
      }
    );
  } catch {
    /* hydrate 前など */
  }
}

/**
 * タイマー非稼働の「休憩終了待ち」などの名残を捨てる。
 * ドック／ホーム戻りで /break 完了画面へ引き戻されるのを防ぐ。
 */
function dismissAbandonedSessionContinue(): void {
  try {
    const s = useAppStore.getState();
    // 動いているタイマーは消さない
    if (s.currentBlock) return;
    if (s.isStudying && s.studyingStartedAt != null) return;

    const needsDismiss =
      s.freeTimeAwaitingContinue ||
      s.studyPickupAwaitingContinue ||
      s.restFirstPath ||
      s.restFirstExtensionActive ||
      s.restFirstSpecialFreeTimeOnly ||
      (s.isStudying && s.studyingStartedAt == null);

    if (!needsDismiss) return;

    continueDismissedAtMs = Date.now();
    useAppStore.setState({
      freeTimeAwaitingContinue: false,
      freeTimeCompletedMinutes: 0,
      freeTimeContinueMode: null,
      freeTimeExtensionCount: 0,
      // ホーム戻りではお迎え完了待ちも捨てる（危機 preserve の根拠を残さない）
      studyPickupAwaitingContinue: false,
      restFirstPath: false,
      restFirstExtensionActive: false,
      restFirstSpecialFreeTimeOnly: false,
      isStudying: false,
      studyingStartedAt: null,
    });

    const uid = getCachedAuthUid();
    if (uid && shouldPersistAppData()) {
      persistSessionSnapshot(uid);
    }
  } catch {
    /* hydrate 前など */
  }
}

/**
 * ←ホーム／ドックホームで Push を即座に破棄する（溜め込み禁止）。
 * React effect に任せると順序・B1 早期 return で cancel が走らないことがある。
 * 未来のお迎え予約だけはユーザー意思として残し、それ以外は待たずに消す。
 */
function cancelNotificationsOnIntentionalHome(): void {
  void (async () => {
    try {
      const { isGuestModeActive } = await import("@/lib/guestMode");
      if (isGuestModeActive()) return;
      const {
        cancelAllCrisisForExtend,
        cancelFreeTimeNotifications,
        cancelStudyEndNotification,
        cancelStudyPickupNotification,
        isStudyPickupLadderSynced,
        reconcileStudyPickupPushFromStore,
        retryNotificationSchedule,
      } = await import("@/lib/notifications/notificationService");
      const { reservationFireAtMs } = await import("@/lib/studyPickup");

      // FT cancel が deferred お迎えを消す前に予約有無を見る
      const sBefore = useAppStore.getState();
      const keepPickup = hasFutureStudyPickupBooking(
        sBefore.studyPickup,
        sBefore.studyPickupAwaitingContinue
      );
      const freeTimeEndsAtHint = sBefore.timerEndsAt;

      // 危機・休憩ラダーは待たずに破棄（FT cancel 内でも危機掃除するが、レースで先に切る）
      // 終了間際は cancel 側でラダーだけ残す（危機は捨てる）
      await Promise.all([
        cancelFreeTimeNotifications({
          includeServer: true,
          reason: "intentional-home",
          force: true,
          endsAt: freeTimeEndsAtHint,
        }),
        cancelAllCrisisForExtend("intentional-home"),
        cancelStudyEndNotification({ includeServer: true }),
      ]);

      if (!keepPickup) {
        await cancelStudyPickupNotification({
          reason: "intentional-home-no-booking",
        });
        return;
      }
      // 未来予約のラダーだけ張り直し（危機は上で破棄済み）。
      // 先取り失敗しやすいので必須そろいまで短バースト再試行。
      const fireAt = reservationFireAtMs(sBefore.studyPickup!);
      await retryNotificationSchedule(
        async () => {
          const ok = await reconcileStudyPickupPushFromStore(
            "intentional-home-keep"
          );
          return ok && isStudyPickupLadderSynced(fireAt);
        },
        () => {
          const s = useAppStore.getState();
          return !hasFutureStudyPickupBooking(
            s.studyPickup,
            s.studyPickupAwaitingContinue
          );
        },
        [0, 400, 1_000, 2_000, 4_000]
      );
    } catch (error) {
      console.warn("[push] intentional-home cancel failed", error);
    }
  })();
}

export function allowIntentionalHomeNavigation(durationMs = 8_000): void {
  allowHomeUntilMs = Date.now() + durationMs;
  // H9: 8s 窓切れ／ナビ失敗でも再 schedule しない（claim まで sticky）
  // 終了間際はラダーを残すので sticky を立てない（cancel 側でも二重に skip）
  let endsAtHint: number | null = null;
  try {
    endsAtHint = useAppStore.getState().timerEndsAt ?? null;
  } catch {
    /* hydrate 前など */
  }
  if (!shouldKeepFreeTimeLadderNearEnd(endsAtHint)) {
    markFreeTimeHomeDiscardSticky();
  }
  resetStudyContentOnHomeReturn();
  dismissAbandonedSessionContinue();
  // effect 待ちにせず、ここで Push を切る（速攻 cancel の取りこぼし防止）
  cancelNotificationsOnIntentionalHome();
  if (typeof window !== "undefined") {
    // 直後に hooks が intentionalHome を再評価（pathname 変化待ちで prepare が走り続けない）
    window.dispatchEvent(new Event("astrofocus:home-nav-window-start"));
    window.setTimeout(() => {
      window.dispatchEvent(new Event("astrofocus:home-nav-window-end"));
    }, durationMs + 50);
  }
}

export function isIntentionalHomeNavigationAllowed(): boolean {
  return Date.now() < allowHomeUntilMs;
}

/** ドック等で完了待ちを捨てた直後か（復元・マージの復活抑止） */
export function wasSessionContinueRecentlyDismissed(
  withinMs = 120_000
): boolean {
  if (continueDismissedAtMs <= 0) return false;
  return Date.now() - continueDismissedAtMs < withinMs;
}

export function clearIntentionalHomeNavigation(): void {
  allowHomeUntilMs = 0;
}
