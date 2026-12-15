"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { FreeTimeDurationSheet } from "@/components/FreeTimeDurationSheet";
import { RestFirstBreakCompleteView } from "@/components/RestFirstBreakCompleteView";
import { RewardTimerView } from "@/components/RewardTimerView";
import { StudyingView } from "@/components/StudyingView";
import { StudyTimerView } from "@/components/StudyTimerView";
import { useForceCompleteRedirect } from "@/hooks/useForceCompleteRedirect";
import { useRequireSession } from "@/hooks/useRequireSession";
import { recordFinishedRouteIfNeeded } from "@/lib/dailyRecord";
import { HOME_PATH } from "@/lib/onboardingGate";
import { attemptSessionRestore } from "@/lib/sessionBootstrap";
import { isRouteFinished } from "@/lib/routeComplete";
import {
  isRestFirstSpecialFreeTimeBlock,
} from "@/lib/restFirstPath";
import { isV4StudyingPlan } from "@/lib/v4Session";
import { emitV4Event } from "@/lib/feedback/emitV4Event";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import {
  recoverStudyingFreeTimeAwaitingIfNeeded,
} from "@/lib/restFirstRecovery";
import { useAuth } from "@/components/AuthProvider";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

function SessionShell({
  children,
  chip,
}: {
  children: ReactNode;
  chip?: ReactNode;
}) {
  return (
    <div className="app-screen-shell cosmos-navy-bg">
      {chip}
      <div
        className={`flex-1 flex flex-col items-center justify-center px-6 min-h-0 overflow-hidden pb-[max(0.75rem,env(safe-area-inset-bottom))] ${
          chip
            ? "pt-2"
            : "pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))]"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function SessionRecovering() {
  const { t } = useTranslation();
  return (
    <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg px-6">
      <p className="text-sm text-muted text-center">{t("session.resuming")}</p>
    </div>
  );
}

export default function SessionPage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { user } = useAuth();
  const plan = useAppStore((s) => s.plan);
  const isStudying = useAppStore((s) => s.isStudying);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const remainingSeconds = useAppStore((s) => s.remainingSeconds);
  const isRunning = useAppStore((s) => s.isRunning);
  const completeStudyBlock = useAppStore((s) => s.completeStudyBlock);
  const completeRewardBlock = useAppStore((s) => s.completeRewardBlock);
  const setRunning = useAppStore((s) => s.setRunning);
  const enterFreeTime = useAppStore((s) => s.enterFreeTime);
  const finishStudyingDay = useAppStore((s) => s.finishStudyingDay);
  const updateTensionBonusMinutes = useAppStore(
    (s) => s.updateTensionBonusMinutes
  );
  const routeExtensionSession = useAppStore((s) => s.routeExtensionSession);
  const restFirstPath = useAppStore((s) => s.restFirstPath);
  const restFirstSpecialFreeTimeOnly = useAppStore(
    (s) => s.restFirstSpecialFreeTimeOnly
  );
  const freeTimeAwaitingContinue = useAppStore((s) => s.freeTimeAwaitingContinue);
  const freeTimeCompletedMinutes = useAppStore((s) => s.freeTimeCompletedMinutes);
  const proceedAfterFreeTimeComplete = useAppStore(
    (s) => s.proceedAfterFreeTimeComplete
  );
  const extendFreeTimeAfterComplete = useAppStore(
    (s) => s.extendFreeTimeAfterComplete
  );
  const startStudying = useAppStore((s) => s.startStudying);
  const setRestFirstPath = useAppStore((s) => s.setRestFirstPath);
  const pendingStudySetup = plan?.pendingStudySetup;

  const [extendSheetOpen, setExtendSheetOpen] = useState(false);
  const [isLeavingFreeTimeComplete, setIsLeavingFreeTimeComplete] =
    useState(false);
  const openedExtendFromQuery = useRef(false);
  const searchParams = useSearchParams();

  const restFirstAwaitingStudy =
    restFirstPath &&
    !currentBlock &&
    !isStudying &&
    !restFirstSpecialFreeTimeOnly &&
    !freeTimeAwaitingContinue &&
    pendingStudySetup;

  const rewardPreview =
    currentBlock?.type === "reward" &&
    !isRunning &&
    remainingSeconds === currentBlock.durationMinutes * 60;

  const v4Session = isStudying || isV4StudyingPlan(plan);

  const hasRenderableSession =
    !!plan ||
    !!currentBlock ||
    isStudying ||
    freeTimeAwaitingContinue ||
    routeExtensionSession;

  useForceCompleteRedirect();

  const { ready: sessionReady, recovering } = useRequireSession();

  useEffect(() => {
    if (!user?.uid) return;

    const tryRestore = () => {
      const state = useAppStore.getState();
      const active =
        !!state.plan ||
        !!state.currentBlock ||
        state.isStudying ||
        state.freeTimeAwaitingContinue ||
        state.routeExtensionSession;
      if (active) return true;
      return attemptSessionRestore(user.uid);
    };

    if (tryRestore()) return;

    const id = window.setInterval(() => {
      if (tryRestore()) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || hasRenderableSession || recovering) return;
    const id = window.setTimeout(() => {
      const state = useAppStore.getState();
      if (
        !state.plan &&
        !state.currentBlock &&
        !state.isStudying &&
        !state.freeTimeAwaitingContinue
      ) {
        router.replace(HOME_PATH);
      }
    }, 1500);
    return () => window.clearTimeout(id);
  }, [user?.uid, hasRenderableSession, recovering, router]);

  // 延長推奨通知（?extend=1）→ 完了画面上で延長シートを開く
  // 完了復帰（?resume=1）→ クエリを落とすだけ（完了UIは既存分岐）
  useEffect(() => {
    if (!sessionReady || recovering) return;
    if (openedExtendFromQuery.current) return;
    const extend = searchParams.get("extend") === "1";
    const resume = searchParams.get("resume") === "1";
    if (!extend && !resume) return;
    openedExtendFromQuery.current = true;
    useAppStore.getState().syncTimerFromWallClock();
    recoverStudyingFreeTimeAwaitingIfNeeded({ force: extend });
    const after = useAppStore.getState();
    if (extend && after.freeTimeAwaitingContinue && !after.currentBlock) {
      setExtendSheetOpen(true);
    }
    router.replace("/session");
  }, [sessionReady, recovering, searchParams, router]);

  const finishSession = () => {
    const state = useAppStore.getState();
    const latest = state.plan;
    if (!latest) return;

    if (state.routeExtensionSession) {
      useAppStore.setState({ routeExtensionSession: false });
      recordFinishedRouteIfNeeded();
      router.replace("/complete");
      return;
    }

    if (!isRouteFinished(latest)) return;
    recordFinishedRouteIfNeeded();
    router.replace("/complete");
  };

  const handleStudyDone = () => {
    const finished = completeStudyBlock();
    if (finished) finishSession();
  };

  const handleRewardFinish = () => {
    completeRewardBlock();
    const state = useAppStore.getState();

    if (state.freeTimeAwaitingContinue) {
      if (user) persistSessionSnapshot(user.uid);
      return;
    }

    if (
      state.restFirstPath &&
      !state.currentBlock &&
      !state.restFirstSpecialFreeTimeOnly &&
      !state.isStudying
    ) {
      router.replace("/study");
      return;
    }

    if (
      !state.currentBlock &&
      state.plan &&
      isRouteFinished(state.plan)
    ) {
      finishSession();
    }
  };

  const handleExtendFreeTimeCommit = (minutes: number) => {
    emitV4Event("free_time_start", { freeTimeMinutes: minutes });
    extendFreeTimeAfterComplete(minutes);
    if (user) persistSessionSnapshot(user.uid);
  };

  const handleEnterFreeTime = (minutes: number) => {
    emitV4Event("free_time_start", { freeTimeMinutes: minutes });
    enterFreeTime(minutes);
    if (user) persistSessionSnapshot(user.uid);
  };

  const handleProceedToStudySetup = () => {
    const continueMode = useAppStore.getState().freeTimeContinueMode;
    proceedAfterFreeTimeComplete();
    emitV4Event("free_time_return");
    if (user) persistSessionSnapshot(user.uid);
    // 勉強中の自由時間から戻る → StudyingView の再開UIへ
    if (continueMode === "resume-study") return;
    // 「勉強へ進む」→ 経過時間モードを即スタート
    setRestFirstPath(false);
    startStudying({
      timingMode: "elapsed",
      preserveProgress: false,
      autoStart: true,
    });
    if (user) persistSessionSnapshot(user.uid);
  };

  const handleFinishStudyingDay = () => {
    finishStudyingDay();
    if (user) persistSessionSnapshot(user.uid);
    router.replace("/complete");
  };

  useEffect(() => {
    if (restFirstAwaitingStudy) {
      router.replace("/study");
    }
  }, [restFirstAwaitingStudy, router]);

  useEffect(() => {
    if (currentBlock || !useAppStore.getState().routeExtensionSession) return;
    recordFinishedRouteIfNeeded();
    router.replace("/complete");
  }, [currentBlock, routeExtensionSession, router]);

  if (!sessionReady || recovering || !hasRenderableSession) {
    return <SessionRecovering />;
  }

  if (restFirstAwaitingStudy) {
    return <SessionRecovering />;
  }

  if (plan && isRouteFinished(plan) && !routeExtensionSession && !v4Session) {
    return null;
  }

  if (isLeavingFreeTimeComplete) {
    return <SessionRecovering />;
  }

  if (
    freeTimeAwaitingContinue &&
    !currentBlock
  ) {
    const onProceed = handleProceedToStudySetup;

    return (
      <>
        <RestFirstBreakCompleteView
          completedMinutes={freeTimeCompletedMinutes}
          onProceedToStudy={onProceed}
          onExtend={() => setExtendSheetOpen(true)}
        />
        <FreeTimeDurationSheet
          open={extendSheetOpen}
          onClose={() => setExtendSheetOpen(false)}
          onCommit={handleExtendFreeTimeCommit}
          title={t("break.extendTitle")}
          description={t("break.extendDesc")}
          commitLabel={t("break.extendStart")}
        />
      </>
    );
  }

  if (v4Session && !currentBlock) {
    return (
      <SessionShell>
        <StudyingView
          onEnterFreeTime={handleEnterFreeTime}
          onFinishDay={handleFinishStudyingDay}
        />
      </SessionShell>
    );
  }

  if (!currentBlock) {
    return <SessionRecovering />;
  }

  if (currentBlock.type === "study" && routeExtensionSession) {
    const studyPreview =
      !isRunning && remainingSeconds === currentBlock.durationMinutes * 60;

    return (
      <SessionShell>
        <StudyTimerView
          block={currentBlock}
          remainingSeconds={remainingSeconds}
          isPreview={studyPreview}
          onStart={() => setRunning(true)}
          onSkip={handleStudyDone}
        />
      </SessionShell>
    );
  }

  if (currentBlock.type === "study" && !routeExtensionSession) {
    return (
      <SessionShell>
        <StudyingView
          onEnterFreeTime={handleEnterFreeTime}
          onFinishDay={handleFinishStudyingDay}
        />
      </SessionShell>
    );
  }

  if (currentBlock.type === "reward") {
    const isPreview = rewardPreview;
    const isSpecialFreeTimeHead =
      !!plan &&
      isRestFirstSpecialFreeTimeBlock(plan, currentBlock, restFirstPath);

    return (
      <RewardTimerView
        block={currentBlock}
        remainingSeconds={remainingSeconds}
        isPreview={isPreview}
        isRunning={isRunning}
        nextSubject={null}
        subjectsDeferred={false}
        allowSpecialFreeTimeMinuteEdit={isSpecialFreeTimeHead}
        onSpecialFreeTimeMinutesCommit={updateTensionBonusMinutes}
        onStart={() => setRunning(true)}
        onFinish={handleRewardFinish}
      />
    );
  }

  return null;
}
