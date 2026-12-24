"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useForegroundNotificationTimers } from "@/hooks/useForegroundNotificationTimers";
import { isIntentionalHomeNavigationAllowed } from "@/lib/homeNavigation";
import {
  deliverFreeTimeFiveMinuteAlert,
  deliverFreeTimeThirtySecondsAlert,
  deliverFreeTimeThreeMinuteAlert,
  deliverStudyPickupStartAlert,
} from "@/lib/notifications/foregroundAlerts";
import {
  resolveFirstLadderFireAt,
  resolveLadderPrepareDelayMs,
  resolveLadderPreparePhase,
  resolveNextLadderFireAt,
} from "@/lib/notifications/ladderPrepare";
import { STUDY_PICKUP_HYDRATE_GRACE_MS } from "@/lib/notifications/leadWarningTiming";
import {
  cancelStudyPickupCrisisNotification,
  cancelStudyPickupNotification,
  ensureStudyPickupScheduledFromStore,
  getStudyPickupLadderPrepareSnapshot,
  isStudyPickupLadderSynced,
  onStudyPickupAwaitingContinue,
  reconcileStudyPickupPushFromStore,
  resolveStudyPickupLadderShortFreeTime,
  retryNotificationSchedule,
} from "@/lib/notifications/notificationService";
import {
  isReservationPast,
  reservationFireAtMs,
} from "@/lib/studyPickup";
import { useAppStore } from "@/store/useAppStore";
import { useServerPushAllowed } from "@/hooks/useServerPushAllowed";

/**
 * 先行お迎え予約 ↔ サーバー Push 同期。
 *
 * キャンセル方針:
 * - 勉強開始 / 予約なし → ラダーも危機も消す
 * - ホームへ戻る（明示）→ 未来予約は張り直し。期限切れのみ消す
 * - 時刻到来・完了待ち（タイマーなし）→ ラダーのみ消す。危機は残す
 * - 延長タイマー中 → お迎え危機を止め、/break に固定
 * - 予約中 → ラダー + 危機を schedule（未同期なら張り直す）
 *
 * FG: 予約待ち中にアプリ前面なら、自由時間と同じ時刻規則で OS 補助通知。
 */
export function useStudyPickupNotificationSync() {
  const router = useAppRouter();
  const pathname = usePathname();
  const serverPushAllowed = useServerPushAllowed();
  const studyPickup = useAppStore((s) => s.studyPickup);
  const studyPickupAwaitingContinue = useAppStore(
    (s) => s.studyPickupAwaitingContinue
  );
  const currentBlock = useAppStore((s) => s.currentBlock);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const setStudyPickupAwaitingContinue = useAppStore(
    (s) => s.setStudyPickupAwaitingContinue
  );
  const setStudyPickupReservation = useAppStore(
    (s) => s.setStudyPickupReservation
  );
  const genRef = useRef(0);
  const awaitingHandledFireAtRef = useRef<number | null>(null);
  const ladderScheduledFireAtRef = useRef<number | null>(null);

  const activelyStudying =
    isStudying && currentBlock == null && studyingStartedAt != null;
  const ladderFgFireAt =
    studyPickup &&
    !activelyStudying &&
    !isReservationPast(studyPickup) &&
    !studyPickupAwaitingContinue
      ? reservationFireAtMs(studyPickup)
      : null;
  const shortPickupLadder =
    ladderFgFireAt != null &&
    resolveStudyPickupLadderShortFreeTime(ladderFgFireAt);

  useForegroundNotificationTimers({
    endsAt: ladderFgFireAt,
    enabled: ladderFgFireAt != null,
    sessionKey: ladderFgFireAt != null ? `pickup:${ladderFgFireAt}` : undefined,
    shortFreeTimeLadder: shortPickupLadder,
    onFiveMinutes: () =>
      deliverFreeTimeFiveMinuteAlert({ shortFreeTime: shortPickupLadder }),
    onThreeMinutes: deliverFreeTimeThreeMinuteAlert,
    onThirtySeconds: deliverFreeTimeThirtySecondsAlert,
    onEnd: deliverStudyPickupStartAlert,
  });

  // ホーム窓の開始で intentionalHome 分岐を即再評価
  const [, bumpHomeNav] = useState(0);
  useEffect(() => {
    const onBump = () => bumpHomeNav((n) => n + 1);
    window.addEventListener("astrofocus:home-nav-window-start", onBump);
    window.addEventListener("astrofocus:home-nav-window-end", onBump);
    return () => {
      window.removeEventListener("astrofocus:home-nav-window-start", onBump);
      window.removeEventListener("astrofocus:home-nav-window-end", onBump);
    };
  }, []);

  useEffect(() => {
    const gen = ++genRef.current;
    let cancelled = false;

    void (async () => {
      if (!serverPushAllowed) {
        const studyingStartedAtNow = useAppStore.getState().studyingStartedAt;
        const activelyStudyingNow =
          isStudying && currentBlock == null && studyingStartedAtNow != null;
        if (activelyStudyingNow || !studyPickup) return;
        const pastOrAwaiting =
          isReservationPast(studyPickup) || studyPickupAwaitingContinue;
        if (!pastOrAwaiting) return;
        if (pathname?.startsWith("/book-next")) return;
        if (isIntentionalHomeNavigationAllowed()) return;
        if (!studyPickupAwaitingContinue) {
          setStudyPickupAwaitingContinue(true);
        }
        if (
          pathname &&
          !pathname.startsWith("/pickup-complete") &&
          !pathname.startsWith("/session") &&
          !pathname.startsWith("/study") &&
          !pathname.startsWith("/book-next")
        ) {
          router.replace("/pickup-complete");
        }
        return;
      }
      const studyingStartedAtNow = useAppStore.getState().studyingStartedAt;
      const activelyStudyingNow =
        isStudying && currentBlock == null && studyingStartedAtNow != null;
      if (activelyStudyingNow) {
        awaitingHandledFireAtRef.current = null;
        ladderScheduledFireAtRef.current = null;
        await cancelStudyPickupNotification({
          force: true,
          reason: "sync-actively-studying",
        });
        return;
      }

      if (!studyPickup) {
        awaitingHandledFireAtRef.current = null;
        ladderScheduledFireAtRef.current = null;
        // hydrate / クラウド合流直後の一瞬 null で未来予約 Push を殺さない（M14）
        await new Promise((r) => setTimeout(r, STUDY_PICKUP_HYDRATE_GRACE_MS));
        if (cancelled || gen !== genRef.current) return;
        // 猶予後もストアを再評価（単一 reconcile が未来予約を守る）
        if (useAppStore.getState().studyPickup != null) {
          await reconcileStudyPickupPushFromStore("sync-null-reappeared");
          return;
        }
        await cancelStudyPickupNotification({ reason: "sync-no-booking" });
        return;
      }

      const fireAt = reservationFireAtMs(studyPickup);
      const pastOrAwaiting =
        isReservationPast(studyPickup) || studyPickupAwaitingContinue;

      if (pastOrAwaiting) {
        ladderScheduledFireAtRef.current = null;

        // 勉強後の次予約画面では完了待ちへ引き戻さない（期限切れは捨てて新規入力）
        if (pathname?.startsWith("/book-next")) {
          awaitingHandledFireAtRef.current = null;
          if (isReservationPast(studyPickup)) {
            await cancelStudyPickupNotification({
              force: true,
              reason: "sync-book-next-past",
            });
            setStudyPickupReservation(null);
          } else if (studyPickupAwaitingContinue) {
            // 未来予約が残っているのに完了待ち印だけ付いている → 印を外して Push を守る
            setStudyPickupAwaitingContinue(false);
            void reconcileStudyPickupPushFromStore("sync-book-next-clear-awaiting");
          }
          return;
        }

        if (isIntentionalHomeNavigationAllowed()) {
          awaitingHandledFireAtRef.current = null;
          if (isReservationPast(studyPickup)) {
            await cancelStudyPickupNotification({
              force: true,
              reason: "sync-home-past",
            });
            setStudyPickupReservation(null);
          } else {
            // 未来予約はホーム戻りでも消さない
            if (studyPickupAwaitingContinue) {
              setStudyPickupAwaitingContinue(false);
            }
            void reconcileStudyPickupPushFromStore("sync-intentional-home");
          }
          return;
        }

        if (!studyPickupAwaitingContinue) {
          setStudyPickupAwaitingContinue(true);
        }

        if (currentBlock != null) {
          await cancelStudyPickupCrisisNotification();
          if (
            pathname &&
            !pathname.startsWith("/break") &&
            !pathname.startsWith("/session")
          ) {
            router.replace("/break");
          }
          return;
        }

        if (
          pathname &&
          !pathname.startsWith("/pickup-complete") &&
          !pathname.startsWith("/session") &&
          !pathname.startsWith("/study") &&
          !pathname.startsWith("/book-next")
        ) {
          router.replace("/pickup-complete");
        }

        if (awaitingHandledFireAtRef.current !== fireAt) {
          if (cancelled || gen !== genRef.current) return;
          const ok = await onStudyPickupAwaitingContinue(
            fireAt,
            "/pickup-complete"
          );
          if (cancelled || gen !== genRef.current) return;
          if (ok) awaitingHandledFireAtRef.current = fireAt;
        }
        return;
      }

      awaitingHandledFireAtRef.current = null;
      if (cancelled || gen !== genRef.current) return;
      // モジュール同期済みならスキップ。ref だけでは false success を拾う
      if (
        ladderScheduledFireAtRef.current === fireAt &&
        isStudyPickupLadderSynced(fireAt)
      ) {
        return;
      }
      const ok = await retryNotificationSchedule(
        () => reconcileStudyPickupPushFromStore("sync-future-booking"),
        () => cancelled || gen !== genRef.current
      );
      if (cancelled || gen !== genRef.current) return;
      if (ok && isStudyPickupLadderSynced(fireAt)) {
        ladderScheduledFireAtRef.current = fireAt;
      } else {
        ladderScheduledFireAtRef.current = null;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    studyPickup,
    studyPickupAwaitingContinue,
    currentBlock,
    isStudying,
    pathname,
    router,
    setStudyPickupAwaitingContinue,
    setStudyPickupReservation,
    bumpHomeNav,
    serverPushAllowed,
  ]);

  // 送信前準備ループ（全スロットそろえ。完了後は停止）+ 画面復帰で即 tick
  useEffect(() => {
    if (!serverPushAllowed) return;
    const studyingStartedAtNow = useAppStore.getState().studyingStartedAt;
    const activelyStudyingNow =
      isStudying && currentBlock == null && studyingStartedAtNow != null;
    if (!studyPickup || activelyStudyingNow) return;
    if (isReservationPast(studyPickup) || studyPickupAwaitingContinue) return;
    const fireAt = reservationFireAtMs(studyPickup);

    let cancelled = false;
    let timeoutId = 0;

    const planOpts = () => {
      const planNow = Date.now();
      return {
        shortFreeTime: resolveStudyPickupLadderShortFreeTime(fireAt, planNow),
        now: planNow,
      };
    };

    const runPrepareTick = () => {
      if (cancelled) return;
      // Push 予約に画面表示は不要。裏でも必ず schedule
      const hidden = document.visibilityState === "hidden";
      const opts = planOpts();
      const firstBefore = resolveFirstLadderFireAt(fireAt, opts);
      const nextBefore = resolveNextLadderFireAt(fireAt, opts);
      const snapBefore = getStudyPickupLadderPrepareSnapshot(fireAt);
      const phaseBefore = resolveLadderPreparePhase({
        requiredReady: snapBefore.requiredReady,
        softIncomplete: snapBefore.softIncomplete,
        firstFireAt: firstBefore,
        nextFireAt: nextBefore,
        endsAt: fireAt,
        now: opts.now,
      });
      // H12: softIncomplete では preparing バーストを維持しない
      const burst =
        !snapBefore.requiredReady ||
        phaseBefore === "reinforce" ||
        phaseBefore === "preparing"
          ? [0, 400, 1_000, 2_000]
          : [0, 600];

      void retryNotificationSchedule(
        () => ensureStudyPickupScheduledFromStore(),
        () => cancelled,
        burst
      ).then((ok) => {
        if (cancelled) return;
        if (ok && isStudyPickupLadderSynced(fireAt)) {
          ladderScheduledFireAtRef.current = fireAt;
        } else if (!ok) {
          ladderScheduledFireAtRef.current = null;
        }
        const snap = getStudyPickupLadderPrepareSnapshot(fireAt);
        const firstFireAt = resolveFirstLadderFireAt(fireAt, planOpts());
        const nextFireAt = resolveNextLadderFireAt(fireAt, planOpts());
        const phase = resolveLadderPreparePhase({
          requiredReady: snap.requiredReady,
          softIncomplete: snap.softIncomplete,
          firstFireAt,
          nextFireAt,
          endsAt: fireAt,
        });
        const delay = resolveLadderPrepareDelayMs(
          phase,
          firstFireAt,
          Date.now(),
          nextFireAt
        );
        if (delay < 0 || cancelled) return;
        const wait = hidden ? Math.max(delay, 2_000) : delay;
        timeoutId = window.setTimeout(runPrepareTick, wait);
      });
    };

    runPrepareTick();

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timeoutId);
      runPrepareTick();
    };
    const onHomeNavEnd = () => {
      window.clearTimeout(timeoutId);
      runPrepareTick();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("astrofocus:home-nav-window-end", onHomeNavEnd);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("astrofocus:home-nav-window-end", onHomeNavEnd);
    };
  }, [
    studyPickup,
    studyPickupAwaitingContinue,
    isStudying,
    currentBlock,
    serverPushAllowed,
  ]);
}
