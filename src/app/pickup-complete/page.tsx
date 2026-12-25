"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FreeTimeDurationSheet } from "@/components/FreeTimeDurationSheet";
import { HomeBackButton } from "@/components/HomeBackButton";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useTranslation } from "@/components/LocaleProvider";
import { StudyPickupCompleteView } from "@/components/StudyPickupCompleteView";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useAppAccess } from "@/hooks/useAppAccess";
import { emitV4Event } from "@/lib/feedback/emitV4Event";
import { shouldPersistAppData } from "@/lib/guestMode";
import {
  cancelAllCrisisForExtend,
  cancelStudyPickupNotification,
  invalidateCrisisLocalStateForExtend,
  scheduleCrisisNoReturnWipeBurst,
} from "@/lib/notifications/notificationService";
import {
  buildStudyStart,
  firstStudyStartContent,
  pickupStudyStartId,
} from "@/lib/studyStarts";
import { allowIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { HOME_PATH, ONBOARDING_PATH } from "@/lib/onboardingGate";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import {
  formatPickupClock,
  isReservationPast,
} from "@/lib/studyPickup";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

export default function PickupCompletePage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const { user, isGuest, loading, appReady, canUseApp } = useAppAccess();
  const [extendSheetOpen, setExtendSheetOpen] = useState(false);
  const leavingRef = useRef(false);
  const openedExtendFromQuery = useRef(false);
  const studyPickup = useAppStore((s) => s.studyPickup);
  const studyPickupAwaitingContinue = useAppStore(
    (s) => s.studyPickupAwaitingContinue
  );
  const setStudyPickupAwaitingContinue = useAppStore(
    (s) => s.setStudyPickupAwaitingContinue
  );
  const setRestFirstPath = useAppStore((s) => s.setRestFirstPath);
  const initRestFirstSpecialFreeTime = useAppStore(
    (s) => s.initRestFirstSpecialFreeTime
  );
  const ensureFreeTimeLadderForExtend = useAppStore(
    (s) => s.ensureFreeTimeLadderForExtend
  );
  const startSession = useAppStore((s) => s.startSession);
  const studyPickupTasks = useAppStore((s) => s.studyPickupTasks);
  const recordStudyStart = useAppStore((s) => s.recordStudyStart);
  const setStudyPickupReservation = useAppStore(
    (s) => s.setStudyPickupReservation
  );
  const startedLockRef = useRef(false);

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

  useEffect(() => {
    if (loading || !appReady) return;
    if (leavingRef.current) return;
    if (!studyPickup) {
      router.replace("/home");
      return;
    }
    if (isReservationPast(studyPickup) || studyPickupAwaitingContinue) {
      if (!studyPickupAwaitingContinue) {
        setStudyPickupAwaitingContinue(true);
      }
      return;
    }
    router.replace("/home");
  }, [
    loading,
    appReady,
    studyPickup,
    studyPickupAwaitingContinue,
    setStudyPickupAwaitingContinue,
    router,
  ]);

  useEffect(() => {
    if (loading || !appReady) return;
    if (openedExtendFromQuery.current) return;
    if (searchParams.get("extend") !== "1") return;
    openedExtendFromQuery.current = true;
    setExtendSheetOpen(true);
    router.replace("/pickup-complete");
  }, [loading, appReady, searchParams, router]);

  if (loading || !appReady || (!isGuest && !canUseApp)) {
    return <LoadingScreen />;
  }

  if (!studyPickup) {
    return <LoadingScreen />;
  }

  const scheduledClock = formatPickupClock(studyPickup);

  const handleStarted = () => {
    if (startedLockRef.current) return;
    startedLockRef.current = true;
    leavingRef.current = true;
    const { content, subjectId } = firstStudyStartContent(studyPickupTasks);
    recordStudyStart(
      buildStudyStart({
        id: pickupStudyStartId(studyPickup),
        content,
        subjectId,
        scheduledClock,
      })
    );
    setStudyPickupAwaitingContinue(false);
    setStudyPickupReservation(null);
    void cancelStudyPickupNotification({
      force: true,
      reason: "pickup-complete-clear",
    });
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
    allowIntentionalHomeNavigation();
    router.replace(HOME_PATH);
  };

  const handleExtendCommit = (minutes: number) => {
    emitV4Event("free_time_start", { freeTimeMinutes: minutes });
    // 予約は消さない。延長終了後も /pickup-complete の予約フローに戻す
    // currentBlock を先に立ててから危機 wipe
    // （先に cancel すると awaiting+block無しで crisis-only が再予約される）
    setStudyPickupAwaitingContinue(true);
    setRestFirstPath(true);
    initRestFirstSpecialFreeTime(minutes);
    startSession({ autoRun: true });
    if (!useAppStore.getState().currentBlock) return;
    // kick 前にローカル危機を同期破棄（startSession 自動 kick とのレース防止）
    invalidateCrisisLocalStateForExtend("pickup-extend-start");
    // M3: cancelAll 開始前の隙間も wipe burst（cancelAll 内でも再スケジュール）
    scheduleCrisisNoReturnWipeBurst("pickup-extend-start");
    // 通常延長と同じく FT / お迎え危機をまとめて消してからラダーを張る
    void (async () => {
      await cancelAllCrisisForExtend("pickup-extend-start");
      ensureFreeTimeLadderForExtend(minutes);
    })();
    leavingRef.current = true;
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
    router.replace("/break");
  };

  return (
    <div className="app-screen-shell relative">
      <div className="absolute left-4 top-[max(0.75rem,env(safe-area-inset-top))] z-20">
        <HomeBackButton />
      </div>
      <StudyPickupCompleteView
        scheduledClock={scheduledClock}
        onStarted={handleStarted}
        onExtend={() => setExtendSheetOpen(true)}
      />
      <FreeTimeDurationSheet
        open={extendSheetOpen}
        onClose={() => setExtendSheetOpen(false)}
        onCommit={handleExtendCommit}
        title={t("break.extendTitle")}
        description={t("break.extendDesc")}
        commitLabel={t("break.extendStart")}
      />
    </div>
  );
}
