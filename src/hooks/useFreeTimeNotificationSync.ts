"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { resolveForcedSessionReturnPath } from "@/lib/activeSessionPath";
import {
  isIntentionalHomeNavigationAllowed,
} from "@/lib/homeNavigation";
import { isV4FreeTimeRewardBlock } from "@/lib/notifications/isV4FreeTimeReward";
import {
  resolveFirstLadderFireAt,
  resolveLadderPrepareDelayMs,
  resolveLadderPreparePhase,
  resolveNextLadderFireAt,
  shouldForceLadderRewrite,
} from "@/lib/notifications/ladderPrepare";
import {
  EVENT_END_BACKUP_MS,
  LADDER_DELIVERY_WINDOW_JOIN_MS,
  isPushWindowFullyExpired,
  shouldUseShortFreeTimeLadder,
} from "@/lib/notifications/leadWarningTiming";
import {
  shouldAllowFreeTimeEndGrace,
  shouldPreserveCrisisNoReturn,
} from "@/lib/notifications/notificationContext";
import {
  isFreeTimeHomeDiscardSticky,
  shouldCancelLadderOnEarlyProceed,
} from "@/lib/notifications/freeTimePushGuard";
import {
  buildFreeTimeAwaitingCrisisHandledKey,
  shouldRetainAwaitingCrisisHandledKey,
} from "@/lib/notifications/crisisWipeGuard";
import {
  cancelAllCrisisForExtend,
  cancelFreeTimeNotifications,
  getCrisisNoReturnAnchor,
  getFreeTimeLadderPrepareSnapshot,
  getFreeTimePushEpoch,
  isCrisisNoReturnWipeActive,
  onFreeTimeAwaitingContinue,
  retryNotificationSchedule,
  scheduleFreeTimeNotifications,
  wipeCrisisNoReturnReservations,
} from "@/lib/notifications/notificationService";
import { emitFreeTimePushDebugBeacon } from "@/lib/push/debugBeacon";
import { HOME_PATH } from "@/lib/onboardingGate";
import { isLiveFreeTimeTimer } from "@/lib/sessionSnapshot";
import { isStudyPickupAwaitingFlow } from "@/lib/studyPickup";
import { useAppStore } from "@/store/useAppStore";
import { useServerPushAllowed } from "@/hooks/useServerPushAllowed";

/** PWA 再起動などで一瞬非タイマー画面に居ても、すぐ戻るなら Push を消さない */
function shouldPreservePushOnPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (isIntentionalHomeNavigationAllowed()) return false;
  return (
    resolveForcedSessionReturnPath(pathname, useAppStore.getState()) != null
  );
}

/** 終了通知が dispatch されるまで待つ猶予（完了画面に留まっている場合のみ） */
const END_NOTICE_GRACE_MS = 120_000;

function resolveFreeTimeReturnUrl(
  pathname: string,
  restFirstPath: boolean,
  restFirstSpecialFreeTimeOnly: boolean,
  restFirstExtensionActive: boolean,
  freeTimeContinueMode: "study-setup" | "resume-study" | null
): string {
  if (isStudyPickupAwaitingFlow(useAppStore.getState())) {
    return "/pickup-complete";
  }
  if (freeTimeContinueMode === "resume-study") return "/session?resume=1";
  if (pathname.startsWith("/break")) return "/break?resume=1";
  if (
    restFirstPath &&
    (restFirstSpecialFreeTimeOnly || restFirstExtensionActive)
  ) {
    return "/break?resume=1";
  }
  return "/session?resume=1";
}

function ladderDeliveryOpen(scheduledEnd: number, now = Date.now()): boolean {
  // end + backup がまだ届き得る間はサーバー ladder を消さない
  return !isPushWindowFullyExpired(scheduledEnd, EVENT_END_BACKUP_MS, now);
}

/**
 * 自由時間タイマーと通知を同期。
 *
 * 方針（欠報防止）:
 * - フリータイムが生きている間（endsAt 未来）は、画面離脱・一時停止でも
 *   サーバー Push を cancel しない（Instagram / メニューでも呼び戻す）
 * - freeTimePushAlive の一時 false だけでは cancel しない（B1）
 * - 明示ホーム戻り・ブロック終了・早期終了でのみ cancel
 * - 自然終了後: end/backup 配信窓＋完了画面 grace が終わるまで ladder を残す
 * - lastScheduledEndsAt はラダー予約成功時点で更新（危機は独立）
 */
export function useFreeTimeNotificationSync(): void {
  const pathname = usePathname();
  const serverPushAllowed = useServerPushAllowed();
  const currentBlock = useAppStore((s) => s.currentBlock);
  const plan = useAppStore((s) => s.plan);
  const timerEndsAt = useAppStore((s) => s.timerEndsAt);
  const restFirstSpecialFreeTimeOnly = useAppStore(
    (s) => s.restFirstSpecialFreeTimeOnly
  );
  const restFirstExtensionActive = useAppStore((s) => s.restFirstExtensionActive);
  const freeTimeAwaitingContinue = useAppStore((s) => s.freeTimeAwaitingContinue);
  const studyPickupAwaitingContinue = useAppStore(
    (s) => s.studyPickupAwaitingContinue
  );
  const isRunning = useAppStore((s) => s.isRunning);
  const remainingSeconds = useAppStore((s) => s.remainingSeconds);
  const restFirstPath = useAppStore((s) => s.restFirstPath);
  const freeTimeContinueMode = useAppStore((s) => s.freeTimeContinueMode);

  const liveFreeTimeTimer = isLiveFreeTimeTimer({
    currentBlock,
    timerEndsAt,
    isRunning,
    remainingSeconds,
  });

  const lastScheduledEndsAt = useRef<number | null>(null);
  const lastScheduledEpoch = useRef<number>(-1);
  const awaitingCrisisHandledKeyRef = useRef<string | null>(null);
  const prevAliveRef = useRef<boolean | null>(null);
  const [, bumpHomeNav] = useState(0);

  // 明示ホーム窓の開始／終了で freeTimePushAlive を再評価
  useEffect(() => {
    const onBump = () => bumpHomeNav((n) => n + 1);
    window.addEventListener("astrofocus:home-nav-window-start", onBump);
    window.addEventListener("astrofocus:home-nav-window-end", onBump);
    return () => {
      window.removeEventListener("astrofocus:home-nav-window-start", onBump);
      window.removeEventListener("astrofocus:home-nav-window-end", onBump);
    };
  }, []);

  const isFreeTime = isV4FreeTimeRewardBlock({
    currentBlock,
    plan,
    restFirstSpecialFreeTimeOnly,
    restFirstExtensionActive,
    restFirstPath,
  });

  const endsAtLive =
    timerEndsAt != null &&
    Number.isFinite(timerEndsAt) &&
    timerEndsAt > Date.now();

  const intentionalHome = isIntentionalHomeNavigationAllowed();
  // H9: intentional-home 後 sticky（claim まで再 alive しない）
  const homeDiscardSticky = isFreeTimeHomeDiscardSticky();

  /**
   * フリータイム進行中（画面外・一時停止でも Push を残す）。
   * 明示ホーム中・ホーム画面上では alive にしない（cancel 後の再 schedule 防止）。
   */
  const onHomePath =
    pathname === HOME_PATH || pathname === "/" || pathname == null;
  const freeTimePushAlive =
    isFreeTime &&
    endsAtLive &&
    !freeTimeAwaitingContinue &&
    !intentionalHome &&
    !homeDiscardSticky &&
    !onHomePath;

  const returnUrl = resolveFreeTimeReturnUrl(
    pathname ?? "",
    restFirstPath,
    restFirstSpecialFreeTimeOnly,
    restFirstExtensionActive,
    freeTimeContinueMode
  );
  const returnUrlRef = useRef(returnUrl);
  returnUrlRef.current = returnUrl;

  // A: freeTimePushAlive の変化を追う（+ 一時的なサーバー debug beacon）
  useEffect(() => {
    if (prevAliveRef.current === freeTimePushAlive) return;
    console.info("[push] free-time: freeTimePushAlive changed", {
      from: prevAliveRef.current,
      to: freeTimePushAlive,
      isFreeTime,
      endsAtLive,
      freeTimeAwaitingContinue,
      intentionalHome,
      timerEndsAt,
    });
    emitFreeTimePushDebugBeacon("alive-changed", {
      from: prevAliveRef.current,
      to: freeTimePushAlive,
      value: freeTimePushAlive,
      endsAt: timerEndsAt,
      isFreeTime,
      awaitingContinue: freeTimeAwaitingContinue,
      intentionalHome,
      nowMs: Date.now(),
    });
    prevAliveRef.current = freeTimePushAlive;
  }, [
    freeTimePushAlive,
    isFreeTime,
    endsAtLive,
    freeTimeAwaitingContinue,
    intentionalHome,
    timerEndsAt,
  ]);

  // 送信前準備ループ: 全スロットが揃うまで短間隔。揃ったら停止（reinforce/gap-fill なし）
  // kickFreeTimePushFromStore と併用。pathname 変化で in-flight を殺さないよう returnUrl は ref
  useEffect(() => {
    if (!serverPushAllowed) return;
    if (!freeTimePushAlive || timerEndsAt == null) {
      if (isFreeTime || timerEndsAt != null) {
        emitFreeTimePushDebugBeacon("schedule-effect", {
          reason: !freeTimePushAlive ? "not-alive" : "timer-null",
          returned: true,
          value: freeTimePushAlive,
          isFreeTime,
          timerEndsAtNull: timerEndsAt == null,
          timerEndsAt: timerEndsAt,
          endsAt: timerEndsAt,
          awaitingContinue: freeTimeAwaitingContinue,
          intentionalHome,
          nowMs: Date.now(),
        });
      }
      return;
    }

    const durationMs =
      currentBlock?.durationMinutes != null &&
      Number.isFinite(currentBlock.durationMinutes)
        ? currentBlock.durationMinutes * 60_000
        : null;
    const shortFreeTime = shouldUseShortFreeTimeLadder(durationMs);
    let cancelled = false;
    let timeoutId = 0;

    const planOpts = () => ({
      shortFreeTime,
      now: Date.now(),
    });

    const runPrepareTick = async () => {
      if (cancelled) return;
      // Push 予約に画面表示は不要。裏でも必ず schedule（欠報の主因だった）
      const hidden =
        typeof document !== "undefined" &&
        document.visibilityState === "hidden";

      const now = Date.now();
      const firstFireAt = resolveFirstLadderFireAt(timerEndsAt, planOpts());
      const nextFireAt = resolveNextLadderFireAt(timerEndsAt, planOpts());
      const snapBefore = getFreeTimeLadderPrepareSnapshot(timerEndsAt);
      const phaseBefore = resolveLadderPreparePhase({
        requiredReady: snapBefore.requiredReady,
        softIncomplete: snapBefore.softIncomplete,
        crisisIncomplete: snapBefore.crisisIncomplete,
        firstFireAt,
        nextFireAt,
        endsAt: timerEndsAt,
        now,
      });
      const forceRewrite = shouldForceLadderRewrite(phaseBefore);

      emitFreeTimePushDebugBeacon("schedule-effect", {
        reason: "prepare-tick",
        returned: false,
        timerEndsAt,
        endsAt: timerEndsAt,
        firstFireAt,
        nowMs: now,
      });

      // prepare は常に再 upsert。失敗時は短いバースト再試行
      // H12: softIncomplete では preparing を維持しない（必須/危機のみ）
      const ladderOk = await retryNotificationSchedule(
        () =>
          scheduleFreeTimeNotifications(timerEndsAt, returnUrlRef.current, {
            durationMs,
            forceRewrite,
          }),
        () => cancelled,
        !snapBefore.requiredReady ||
        snapBefore.crisisIncomplete ||
        phaseBefore === "reinforce" ||
        phaseBefore === "preparing"
          ? [0, 400, 1_000, 2_000]
          : [0, 600]
      );
      if (cancelled) return;

      if (ladderOk) {
        lastScheduledEndsAt.current = timerEndsAt;
        lastScheduledEpoch.current = getFreeTimePushEpoch();
        console.info("[push] free-time: prepare required ready", {
          endsAt: timerEndsAt,
          phase: phaseBefore,
          forceRewrite,
        });
      }

      const snap = getFreeTimeLadderPrepareSnapshot(timerEndsAt);
      const firstAfter = resolveFirstLadderFireAt(timerEndsAt, planOpts());
      const nextAfter = resolveNextLadderFireAt(timerEndsAt, planOpts());
      const phase = resolveLadderPreparePhase({
        requiredReady: snap.requiredReady,
        softIncomplete: snap.softIncomplete,
        crisisIncomplete: snap.crisisIncomplete,
        firstFireAt: firstAfter,
        nextFireAt: nextAfter,
        endsAt: timerEndsAt,
      });
      const delay = resolveLadderPrepareDelayMs(
        phase,
        firstAfter,
        Date.now(),
        nextAfter
      );
      emitFreeTimePushDebugBeacon("prepare-phase", {
        phase,
        delay,
        requiredReady: snap.requiredReady,
        softIncomplete: snap.softIncomplete,
        firstFireAt,
        endsAt: timerEndsAt,
        nowMs: Date.now(),
      });
      if (delay < 0 || cancelled) return;
      // 裏では間隔を少し広げつつ止めない
      const wait = hidden ? Math.max(delay, 2_000) : delay;
      timeoutId = window.setTimeout(() => {
        void runPrepareTick();
      }, wait);
    };

    void runPrepareTick();

    const onVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      window.clearTimeout(timeoutId);
      void runPrepareTick();
    };
    const onHomeNavEnd = () => {
      window.clearTimeout(timeoutId);
      void runPrepareTick();
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("pageshow", onVisible);
      window.addEventListener("astrofocus:home-nav-window-end", onHomeNavEnd);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("pageshow", onVisible);
        window.removeEventListener(
          "astrofocus:home-nav-window-end",
          onHomeNavEnd
        );
      }
    };
  }, [
    freeTimePushAlive,
    timerEndsAt,
    isFreeTime,
    freeTimeAwaitingContinue,
    intentionalHome,
    currentBlock?.durationMinutes,
    serverPushAllowed,
  ]);

  // cancel / 危機維持
  useEffect(() => {
    if (!serverPushAllowed) return;
    // 生きている間は FT ラダー cancel しない。
    // 延長中は no-return 危機の「予約行」を消し続ける。
    if (freeTimePushAlive) {
      awaitingCrisisHandledKeyRef.current = null;
      if (isCrisisNoReturnWipeActive()) {
        // 予約行は purge（DELETE）。頻繁な soft-cancel 積み上げはしない
        void wipeCrisisNoReturnReservations("live-ft-wipe");
        const id = window.setInterval(() => {
          if (!isCrisisNoReturnWipeActive()) return;
          void wipeCrisisNoReturnReservations("live-ft-wipe-tick");
        }, 20_000);
        return () => window.clearInterval(id);
      }
      return;
    }

    if (shouldPreservePushOnPath(pathname)) return;

    const scheduledEnd = lastScheduledEndsAt.current;

    // 明示ホームは B1 より先。進行中 FT でも「←ホーム」したら Push を落とす
    // （終了間際は cancel 側でラダーだけ残す）
    if (intentionalHome) {
      const endsAtHint =
        scheduledEnd ?? (typeof timerEndsAt === "number" ? timerEndsAt : null);
      lastScheduledEndsAt.current = null;
      lastScheduledEpoch.current = -1;
      awaitingCrisisHandledKeyRef.current = null;
      // 実 cancel は allowIntentionalHomeNavigation 内で即時実行済み。
      // ここは hooks 側の「予約済み」印のクリアと、取りこぼし再 cancel。
      void cancelFreeTimeNotifications({
        includeServer: true,
        reason: "intentional-home",
        force: true,
        endsAt: endsAtHint,
      });
      void cancelAllCrisisForExtend("intentional-home-hook");
      return;
    }

    // B1: endsAt が未来かつフリータイム中なら cancel しない
    // （ルートガードでセッションに戻るため、進行中 FT の予約は残す）
    if (isFreeTime && endsAtLive) {
      console.info(
        "[push] free-time: skip cancel (live free-time)",
        {
          timerEndsAt,
          freeTimeAwaitingContinue,
          intentionalHome,
          scheduledEnd,
        }
      );
      return;
    }

    const now = Date.now();
    const endPassed = scheduledEnd != null && scheduledEnd <= now;
    const keepLadderForDelivery =
      scheduledEnd != null && ladderDeliveryOpen(scheduledEnd, now);

    // ホーム画面では危機を立て直さない（cancel 後の復活防止）
    // 終了間際は cancel 側でラダーだけ残す
    if (onHomePath) {
      const endsAtHint =
        scheduledEnd ?? (typeof timerEndsAt === "number" ? timerEndsAt : null);
      lastScheduledEndsAt.current = null;
      awaitingCrisisHandledKeyRef.current = null;
      void cancelFreeTimeNotifications({
        includeServer: true,
        reason: "on-home-path",
        force: true,
        endsAt: endsAtHint,
      });
      void cancelAllCrisisForExtend("on-home-path");
      return;
    }

    // 早期「先に進む」: 救済窓より前ならラダーを即破棄。
    // scheduledEnd==null だけでは破棄しない（印消失＋終了間際で 30s/ちょうど欠報になる）。
    const endsAtForEarly =
      scheduledEnd ?? (typeof timerEndsAt === "number" ? timerEndsAt : null);
    if (
      (freeTimeAwaitingContinue || studyPickupAwaitingContinue) &&
      shouldCancelLadderOnEarlyProceed(endsAtForEarly, now)
    ) {
      lastScheduledEndsAt.current = null;
      void cancelFreeTimeNotifications({
        includeServer: true,
        reason: "early-proceed-clear-ladder",
        force: true,
        endsAt: endsAtForEarly,
      });
      if (
        shouldPreserveCrisisNoReturn(
          pathname ?? "",
          freeTimeAwaitingContinue,
          studyPickupAwaitingContinue,
          liveFreeTimeTimer
        )
      ) {
        const endsAt = endsAtForEarly ?? undefined;
        const crisisKey = buildFreeTimeAwaitingCrisisHandledKey({
          phase: "early",
          endsAt,
          returnUrl,
        });
        if (
          awaitingCrisisHandledKeyRef.current !== crisisKey ||
          getCrisisNoReturnAnchor() == null
        ) {
          void onFreeTimeAwaitingContinue(returnUrl, { endsAt }).then((ok) => {
            if (
              shouldRetainAwaitingCrisisHandledKey({
                scheduleOk: ok,
                wipeActive: isCrisisNoReturnWipeActive(),
              })
            ) {
              awaitingCrisisHandledKeyRef.current = crisisKey;
            }
          });
        }
      }
      return;
    }

    // 自然終了直後〜配信窓 / 完了待ち: end・backup が飛ぶまで残す
    if (
      endPassed &&
      (keepLadderForDelivery ||
        shouldAllowFreeTimeEndGrace(
          pathname,
          freeTimeAwaitingContinue,
          studyPickupAwaitingContinue
        ) ||
        isFreeTime)
    ) {
      const graceLeft = Math.max(
        0,
        Math.max(
          // M9: prepare stop / catch-up と同じ配信窓 join（旧 LATE_JOIN 30s との不一致を解消）
          scheduledEnd! + EVENT_END_BACKUP_MS + LADDER_DELIVERY_WINDOW_JOIN_MS,
          scheduledEnd! + END_NOTICE_GRACE_MS
        ) - now
      );
      const id = window.setTimeout(() => {
        lastScheduledEndsAt.current = null;
        void cancelFreeTimeNotifications({
          includeServer: true,
          reason: "end-grace-elapsed",
          force: true,
        });
      }, graceLeft);
      // ライブ延長中は危機を立て直さない（他枝と同じ preserve ゲート）
      const crisisKey = buildFreeTimeAwaitingCrisisHandledKey({
        phase: "grace",
        endsAt: scheduledEnd,
        returnUrl,
      });
      if (
        shouldPreserveCrisisNoReturn(
          pathname ?? "",
          freeTimeAwaitingContinue,
          studyPickupAwaitingContinue,
          liveFreeTimeTimer
        ) &&
        (awaitingCrisisHandledKeyRef.current !== crisisKey ||
          getCrisisNoReturnAnchor() == null)
      ) {
        void onFreeTimeAwaitingContinue(returnUrl, {
          endsAt: scheduledEnd,
        }).then((ok) => {
          if (
            shouldRetainAwaitingCrisisHandledKey({
              scheduleOk: ok,
              wipeActive: isCrisisNoReturnWipeActive(),
            })
          ) {
            awaitingCrisisHandledKeyRef.current = crisisKey;
          }
        });
      }
      return () => window.clearTimeout(id);
    }

    // フリータイム終了・ブロック消滅 → ladder は配信窓後だけ cancel。危機は条件付きで残す
    if (!isFreeTime || freeTimeAwaitingContinue) {
      if (keepLadderForDelivery && scheduledEnd != null) {
        // soft_backup(+14s) + catch-up 配信窓まで残す（M9: prepare と同じ join）
        const wait = Math.max(
          0,
          scheduledEnd + EVENT_END_BACKUP_MS + LADDER_DELIVERY_WINDOW_JOIN_MS - now
        );
        const id = window.setTimeout(() => {
          lastScheduledEndsAt.current = null;
          void cancelFreeTimeNotifications({
            includeServer: true,
            reason: "post-end-delivery-window",
            force: true,
          });
        }, wait);
        const crisisKey = buildFreeTimeAwaitingCrisisHandledKey({
          phase: "awaiting",
          endsAt: scheduledEnd,
          returnUrl,
        });
        if (
          shouldPreserveCrisisNoReturn(
            pathname ?? "",
            freeTimeAwaitingContinue,
            studyPickupAwaitingContinue,
            liveFreeTimeTimer
          )
        ) {
          if (
            awaitingCrisisHandledKeyRef.current !== crisisKey ||
            getCrisisNoReturnAnchor() == null
          ) {
            void onFreeTimeAwaitingContinue(returnUrl, {
              endsAt: scheduledEnd,
            }).then((ok) => {
              if (
                shouldRetainAwaitingCrisisHandledKey({
                  scheduleOk: ok,
                  wipeActive: isCrisisNoReturnWipeActive(),
                })
              ) {
                awaitingCrisisHandledKeyRef.current = crisisKey;
              }
            });
          }
        }
        return () => window.clearTimeout(id);
      }

      // 自分が予約した記録があるときだけ cancel（別タブ／hydrate 前の誤爆防止）
      // C7: left-free-time はラダーのみ。危機 wipe しない（guard）。
      // 危機再予約はラダー cancel の後に直列化し、並列 wipe 競合を避ける。
      const preserveCrisis = shouldPreserveCrisisNoReturn(
        pathname ?? "",
        freeTimeAwaitingContinue,
        studyPickupAwaitingContinue,
        liveFreeTimeTimer
      );
      const endsAtForCrisis = scheduledEnd ?? timerEndsAt ?? undefined;
      const crisisKey = buildFreeTimeAwaitingCrisisHandledKey({
        phase: "awaiting",
        endsAt: endsAtForCrisis,
        returnUrl,
      });
      const scheduleAwaitingCrisis = () => {
        if (!preserveCrisis) return;
        if (
          awaitingCrisisHandledKeyRef.current === crisisKey &&
          getCrisisNoReturnAnchor() != null
        ) {
          return;
        }
        void onFreeTimeAwaitingContinue(returnUrl, {
          endsAt: endsAtForCrisis,
        }).then((ok) => {
          if (
            shouldRetainAwaitingCrisisHandledKey({
              scheduleOk: ok,
              wipeActive: isCrisisNoReturnWipeActive(),
            })
          ) {
            awaitingCrisisHandledKeyRef.current = crisisKey;
          }
        });
      };

      if (scheduledEnd != null) {
        lastScheduledEndsAt.current = null;
        const ladderReason = freeTimeAwaitingContinue
          ? "awaiting-continue-no-delivery-window"
          : "left-free-time";
        void cancelFreeTimeNotifications({
          includeServer: true,
          reason: ladderReason,
          force: true,
        }).then(() => {
          scheduleAwaitingCrisis();
        });
      } else {
        scheduleAwaitingCrisis();
      }
      if (!preserveCrisis && !freeTimeAwaitingContinue && !studyPickupAwaitingContinue) {
        awaitingCrisisHandledKeyRef.current = null;
        void cancelAllCrisisForExtend("left-awaiting-context");
      }
      return;
    }

    // endsAt 切れ・配信窓も過ぎたときだけ ladder 整理
    if (
      scheduledEnd != null &&
      isPushWindowFullyExpired(scheduledEnd, EVENT_END_BACKUP_MS)
    ) {
      lastScheduledEndsAt.current = null;
      void cancelFreeTimeNotifications({
        includeServer: true,
        reason: "window-fully-expired",
        force: true,
      });
    }
  }, [
    freeTimePushAlive,
    isFreeTime,
    endsAtLive,
    intentionalHome,
    onHomePath,
    timerEndsAt,
    pathname,
    freeTimeAwaitingContinue,
    studyPickupAwaitingContinue,
    liveFreeTimeTimer,
    returnUrl,
    serverPushAllowed,
  ]);
}
