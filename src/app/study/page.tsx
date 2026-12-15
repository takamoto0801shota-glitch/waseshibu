"use client";

import { useEffect, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { RecordsCosmosBoard } from "@/components/records/RecordsCosmosBoard";
import { LoadingScreen } from "@/components/LoadingScreen";
import { SessionFlowChip } from "@/components/SessionFlowChip";
import { BreakAfterTasksCard } from "@/components/BreakAfterTasksCard";
import { StudyTimingModePicker } from "@/components/StudyTimingModePicker";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppAccess } from "@/hooks/useAppAccess";
import { useAuth } from "@/components/AuthProvider";
import { emitTapFeedback, emitV4Event } from "@/lib/feedback/emitV4Event";
import {
  BREAK_AFTER_TASKS_SYNC_EVENT,
  hasCompleteAfterTaskRow,
  readAfterTaskRows,
} from "@/lib/breakAfterTasks";
import { ONBOARDING_PATH } from "@/lib/onboardingGate";
import { shouldPersistAppData } from "@/lib/guestMode";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

export default function StudySetupPage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { isGuest, loading, appReady, canUseApp } = useAppAccess();
  const studyingElapsedSeconds = useAppStore((s) => s.studyingElapsedSeconds);
  const startStudying = useAppStore((s) => s.startStudying);
  const continueStudyingSession = useAppStore((s) => s.continueStudyingSession);
  const setRestFirstPath = useAppStore((s) => s.setRestFirstPath);

  const [showAfterTasksHint, setShowAfterTasksHint] = useState(false);

  // 勉強進捗があるとき: 主＝続きから／副＝最初から（機能も入れ替え）
  const canContinueFromBefore = studyingElapsedSeconds > 0;

  useEffect(() => {
    if (loading || !appReady) return;
    if (isGuest) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!canUseApp) {
      router.replace(ONBOARDING_PATH);
    }
  }, [loading, appReady, isGuest, user, canUseApp, router]);

  // 休憩と同じ: 科目＋やることが1行揃ったらヒントを消す
  useEffect(() => {
    const clearHintIfReady = () => {
      if (hasCompleteAfterTaskRow(readAfterTaskRows())) {
        setShowAfterTasksHint(false);
      }
    };
    clearHintIfReady();
    window.addEventListener(BREAK_AFTER_TASKS_SYNC_EVENT, clearHintIfReady);
    return () => {
      window.removeEventListener(BREAK_AFTER_TASKS_SYNC_EVENT, clearHintIfReady);
    };
  }, []);

  if (loading || !appReady || (!isGuest && !canUseApp)) {
    return <LoadingScreen />;
  }

  const requireAfterTasks = (): boolean => {
    if (!hasCompleteAfterTaskRow()) {
      setShowAfterTasksHint(true);
      return false;
    }
    setShowAfterTasksHint(false);
    return true;
  };

  const startElapsedNow = () => {
    if (!requireAfterTasks()) {
      emitTapFeedback("light");
      return;
    }
    emitTapFeedback("study");
    emitV4Event("study_start");
    setRestFirstPath(false);
    startStudying({
      timingMode: "elapsed",
      preserveProgress: false,
      autoStart: true,
    });
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
    router.replace("/session");
  };

  const handleContinueFromBreak = () => {
    emitTapFeedback("study");
    emitV4Event("study_start");
    setRestFirstPath(false);
    continueStudyingSession();
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
    router.replace("/session");
  };

  return (
    <div className="app-screen-shell cosmos-navy-bg">
      <SessionFlowChip>{t("study.chip")}</SessionFlowChip>

      <main className="flex-1 flex flex-col max-w-md mx-auto w-full px-5 min-h-0 overflow-hidden">
        <div className="study-setup-stack mt-8 flex flex-col gap-4 pb-4">
          <RecordsCosmosBoard />

          <StudyTimingModePicker
            mode={null}
            onSelectElapsed={startElapsedNow}
          />

          <BreakAfterTasksCard visibleRows={2} />
        </div>
      </main>

      <div className="app-screen-footer">
        {showAfterTasksHint ? (
          <p className="mb-2 text-center text-[0.7rem] font-medium leading-snug text-muted/70">
            {t("study.afterTasksStartHint")}
          </p>
        ) : null}
        {canContinueFromBefore ? (
          <button
            type="button"
            onClick={handleContinueFromBreak}
            className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full h-14 text-lg font-bold"
          >
            {t("study.continueFromBefore")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
