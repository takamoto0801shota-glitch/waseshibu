"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { ClosingFlow } from "@/components/closing/ClosingFlow";
import { FreeTimeTimerLayout } from "@/components/FreeTimeTimerLayout";
import { SessionProofReveal } from "@/components/SessionProofReveal";
import { SessionReflectionView } from "@/components/SessionReflectionView";
import { useTranslation } from "@/components/LocaleProvider";
import {
  withStageGradient,
} from "@/components/SunGradientText";
import { useRequirePlan } from "@/hooks/useRequirePlan";
import { allowIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { getCachedAuthUid, HOME_PATH } from "@/lib/onboardingGate";
import { isRouteFinished } from "@/lib/routeComplete";
import { isReservationPast } from "@/lib/studyPickup";
import {
  isPlayableReward,
  type StudyCompletionReward,
} from "@/lib/cosmos/studyCompletionReward";
import {
  evolutionStageFromProgress,
  evolutionStageLabelKey,
} from "@/lib/cosmos/evolutionStage";
import { bodyProgressRatio, resolveDisplayBodyId } from "@/lib/cosmos/progress";
import {
  COSMOS_UI_ENABLED,
  RECORDS_COSMOS_ENABLED,
} from "@/lib/cosmos/uiEnabled";
import {
  BREAK_BEFORE_EXTENSION_MINUTES,
  ROUTE_EXTENSION_MINUTES,
} from "@/lib/routeExtension";
import { shouldPersistAppData } from "@/lib/guestMode";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import { useAppStore } from "@/store/useAppStore";

type CompleteView = "choice" | "break";

export default function CompletePage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const plan = useAppStore((s) => s.plan);
  const cosmos = useAppStore((s) => s.cosmos);
  const liveReward = useAppStore((s) => s.pendingStudyCompletionReward);
  const studyTimerEnded = useAppStore((s) => s.studyTimerEnded);
  const isStudying = useAppStore((s) => s.isStudying);
  const awaitingSessionReflection = useAppStore(
    (s) => s.awaitingSessionReflection
  );
  const finishStudyingDay = useAppStore((s) => s.finishStudyingDay);
  const consumeStudyCompletionReward = useAppStore(
    (s) => s.consumeStudyCompletionReward
  );
  const resetSession = useAppStore((s) => s.resetSession);
  const extendRouteAndContinue = useAppStore((s) => s.extendRouteAndContinue);

  const [view, setView] = useState<CompleteView>("choice");
  const [breakSeconds, setBreakSeconds] = useState(
    BREAK_BEFORE_EXTENSION_MINUTES * 60
  );
  const [closingReward, setClosingReward] =
    useState<StudyCompletionReward | null>(() =>
      isPlayableReward(liveReward) ? liveReward : null
    );
  const autoFinishedRef = useRef(false);
  const skippedCosmosClosingRef = useRef(false);
  const leavingForHomeRef = useRef(false);
  const [holdingReflection, setHoldingReflection] = useState(false);
  const [proofRevealDone, setProofRevealDone] = useState(false);

  const planReady = useRequirePlan(HOME_PATH);

  useEffect(() => {
    if (closingReward) return;
    if (isPlayableReward(liveReward)) setClosingReward(liveReward);
  }, [liveReward, closingReward]);

  // Push / タイマー終了から来た場合: 未 finish なら一度だけ確定
  useEffect(() => {
    if (autoFinishedRef.current) return;
    const s = useAppStore.getState();
    if (!s.plan?.v4Studying || s.plan.v4Finished) return;
    if (isPlayableReward(s.pendingStudyCompletionReward)) return;
    const canFinalize =
      s.studyTimerEnded ||
      (s.isStudying && s.studyingStageBaseline != null);
    if (!canFinalize) return;
    autoFinishedRef.current = true;
    finishStudyingDay();
  }, [finishStudyingDay, studyTimerEnded, isStudying, plan?.v4Finished]);

  useEffect(() => {
    if (!plan) return;
    if (
      isRouteFinished(plan) ||
      isPlayableReward(closingReward) ||
      isPlayableReward(liveReward) ||
      awaitingSessionReflection
    ) {
      return;
    }
    router.replace("/menu");
  }, [
    plan,
    router,
    closingReward,
    liveReward,
    awaitingSessionReflection,
  ]);

  useEffect(() => {
    if (view !== "break") return;
    const id = window.setInterval(() => {
      setBreakSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          queueMicrotask(() => {
            extendRouteAndContinue();
            router.replace("/session");
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [view, extendRouteAndContinue, router]);

  const goHomeAfterSession = useCallback(() => {
    if (leavingForHomeRef.current) return;
    leavingForHomeRef.current = true;
    const s = useAppStore.getState();
    s.setStudyPickupAwaitingContinue(false);
    // 期限切れ予約が残っているとお迎え完了へ引き戻される
    if (s.studyPickup && isReservationPast(s.studyPickup)) {
      s.setStudyPickupReservation(null);
    }

    consumeStudyCompletionReward();
    resetSession();
    const uid = getCachedAuthUid();
    if (uid && shouldPersistAppData()) {
      persistSessionSnapshot(uid);
    }
    allowIntentionalHomeNavigation();
    router.replace(HOME_PATH);
  }, [consumeStudyCompletionReward, resetSession, router]);

  const handleClosingComplete = useCallback(() => {
    // 宇宙演出後も振り返りが残っていればそちらへ
    if (useAppStore.getState().awaitingSessionReflection) {
      consumeStudyCompletionReward();
      return;
    }
    goHomeAfterSession();
  }, [consumeStudyCompletionReward, goHomeAfterSession]);

  const handleSeeYouNext = () => {
    if (useAppStore.getState().awaitingSessionReflection) {
      consumeStudyCompletionReward();
      return;
    }
    goHomeAfterSession();
  };

  const handleProofRevealDone = useCallback(() => {
    setProofRevealDone(true);
  }, []);

  const handleReflectionDone = useCallback(() => {
    setHoldingReflection(true);
    const uid = getCachedAuthUid();
    if (uid && shouldPersistAppData()) {
      persistSessionSnapshot(uid);
    }
    goHomeAfterSession();
  }, [goHomeAfterSession]);

  // 既存宇宙 UI オフ時: 記録用の宇宙記録ページへ。それ以外は演出スキップ→振り返り
  useEffect(() => {
    if (COSMOS_UI_ENABLED || skippedCosmosClosingRef.current) return;
    if (!planReady || !plan) return;
    if (
      !(
        (closingReward && !closingReward.consumed) ||
        plan.v4Finished ||
        awaitingSessionReflection
      )
    ) {
      return;
    }
    skippedCosmosClosingRef.current = true;
    if (RECORDS_COSMOS_ENABLED) {
      router.replace("/records/voyage");
      return;
    }
    // 振り返り待ちならこのページに留まる（SessionReflectionView）
    if (awaitingSessionReflection) {
      consumeStudyCompletionReward();
      return;
    }
    goHomeAfterSession();
  }, [
    planReady,
    plan,
    closingReward,
    goHomeAfterSession,
    router,
    awaitingSessionReflection,
    consumeStudyCompletionReward,
  ]);

  // 振り返り送信後〜ホーム遷移中はリセットで plan が消えてもフラッシュしない
  if (holdingReflection || leavingForHomeRef.current) {
    return (
      <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg">
        <p className="text-sm text-muted">{t("common.loading")}</p>
      </div>
    );
  }

  if (!planReady || !plan) {
    return (
      <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg">
        <p className="text-sm text-muted">{t("common.loading")}</p>
      </div>
    );
  }

  // Slice 1: 終了記録を完了／スキップするまで最優先
  const showReflection =
    awaitingSessionReflection &&
    (!COSMOS_UI_ENABLED ||
      !isPlayableReward(closingReward) ||
      Boolean(closingReward?.consumed));
  if (showReflection) {
    const studyMinutes = plan.studyDoneMinutes ?? 0;
    if (!proofRevealDone) {
      return (
        <SessionProofReveal
          studyMinutes={studyMinutes}
          onDone={handleProofRevealDone}
        />
      );
    }
    return (
      <SessionReflectionView
        studyMinutes={studyMinutes}
        onDone={handleReflectionDone}
      />
    );
  }

  const rewardForUi = closingReward;
  const fallbackBodyId = rewardForUi?.bodyId ?? resolveDisplayBodyId(cosmos);
  const fallbackStage =
    rewardForUi?.afterStage ??
    evolutionStageFromProgress(
      bodyProgressRatio(cosmos, fallbackBodyId)
    );
  const fallbackStageName = t(
    evolutionStageLabelKey(fallbackStage, fallbackBodyId)
  );

  if (plan.v4Finished || rewardForUi) {
    if (!COSMOS_UI_ENABLED) {
      return (
        <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg">
          <p className="text-sm text-muted">{t("common.loading")}</p>
        </div>
      );
    }
    if (rewardForUi && !rewardForUi.consumed) {
      return (
        <ClosingFlow
          reward={rewardForUi}
          onComplete={handleClosingComplete}
        />
      );
    }
    if (awaitingSessionReflection) {
      const studyMinutes = plan.studyDoneMinutes ?? 0;
      if (!proofRevealDone) {
        return (
          <SessionProofReveal
            studyMinutes={studyMinutes}
            onDone={handleProofRevealDone}
          />
        );
      }
      return (
        <SessionReflectionView
          studyMinutes={studyMinutes}
          onDone={handleReflectionDone}
        />
      );
    }
    return (
      <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg px-5 gap-4">
        <p className="text-lg font-bold text-center">
          {withStageGradient(
            t(
              rewardForUi?.stageChanged
                ? "closing.titleArrived"
                : "closing.titleGrew"
            ),
            fallbackStageName
          )}
        </p>
        <button
          type="button"
          className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full max-w-sm py-4"
          onClick={handleSeeYouNext}
        >
          {t("closing.seeYouNext")}
        </button>
      </div>
    );
  }

  if (view === "break") {
    return (
      <FreeTimeTimerLayout
        label={t("complete.breakLabel")}
        remainingSeconds={breakSeconds}
        subtext={
          <span className="whitespace-pre-line">
            {t("complete.thenStudy", { n: ROUTE_EXTENSION_MINUTES })}
            {"\n"}
            {t("complete.thenStudy2")}
          </span>
        }
        footer={
          <button
            type="button"
            onClick={() => setView("choice")}
            className="v4-btn-tap w-full max-w-md mx-auto py-3.5 text-sm text-muted"
          >
            {t("common.back")}
          </button>
        }
      />
    );
  }

  const studyMinutes = plan.studyDoneMinutes;
  const rewardMinutes = plan.rewardDoneMinutes;

  return (
    <div className="app-screen-shell cosmos-navy-bg px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex-1 flex flex-col max-w-md mx-auto w-full min-h-0 justify-center overflow-y-auto">
        <header className="text-center mb-8">
          <h1 className="text-3xl font-bold leading-tight">
            {t("complete.routeComplete")}
          </h1>
          <p className="mt-3 text-sm text-muted">{t("complete.enoughForToday")}</p>
        </header>

        <div className="grid grid-cols-2 gap-3 mb-8">
          <div className="v4-hero-card p-5 text-center">
            <p className="text-xs font-bold text-muted mb-2">
              {t("common.studyTime")}
            </p>
            <p className="text-4xl font-bold tabular-nums">{studyMinutes}</p>
            <p className="text-sm font-semibold text-muted mt-1">
              {t("common.min")}
            </p>
          </div>
          <div className="v4-hero-card p-5 text-center">
            <p className="text-xs font-bold text-muted mb-2">
              {t("common.freeTimeLabel")}
            </p>
            <p className="text-4xl font-bold tabular-nums">{rewardMinutes}</p>
            <p className="text-sm font-semibold text-muted mt-1">
              {t("common.min")}
            </p>
          </div>
        </div>

        <p className="text-center text-base font-semibold mb-6">
          {t("complete.addStudy", { n: ROUTE_EXTENSION_MINUTES })}
        </p>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={handleSeeYouNext}
            className="v4-btn-tap w-full py-4 text-base font-bold bg-white/10 border border-white/15 rounded-full"
          >
            {t("closing.seeYouNext")}
          </button>
          <button
            type="button"
            onClick={() => {
              setBreakSeconds(BREAK_BEFORE_EXTENSION_MINUTES * 60);
              setView("break");
            }}
            className="v4-btn-tap w-full py-4 text-base font-bold border border-[color:var(--color-boost)] text-[color:var(--color-boost)] rounded-full"
          >
            {t("complete.afterBreak")}
          </button>
          <button
            type="button"
            onClick={() => {
              extendRouteAndContinue();
              router.replace("/session");
            }}
            className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base font-bold"
          >
            {t("complete.doNow")}
          </button>
        </div>
      </div>
    </div>
  );
}
