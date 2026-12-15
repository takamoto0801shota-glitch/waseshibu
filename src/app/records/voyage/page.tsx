"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ClosingFlow } from "@/components/closing/ClosingFlow";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppRouter } from "@/hooks/useAppRouter";
import { RECORDS_COSMOS_ENABLED } from "@/lib/cosmos/uiEnabled";
import {
  isPlayableReward,
  type StudyCompletionReward,
} from "@/lib/cosmos/studyCompletionReward";
import { allowIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { HOME_PATH } from "@/lib/onboardingGate";
import { isReservationPast } from "@/lib/studyPickup";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

/**
 * 勉強終了後の宇宙記録ページ。
 * 既存の勉強 UI / COSMOS_UI_ENABLED 面は触らず、記録導線として独立。
 */
export default function RecordsVoyagePage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const liveReward = useAppStore((s) => s.pendingStudyCompletionReward);
  const finishStudyingDay = useAppStore((s) => s.finishStudyingDay);
  const consumeStudyCompletionReward = useAppStore(
    (s) => s.consumeStudyCompletionReward
  );
  const resetSession = useAppStore((s) => s.resetSession);

  const [reward, setReward] = useState<StudyCompletionReward | null>(() =>
    isPlayableReward(liveReward) ? liveReward : null
  );
  const autoFinishedRef = useRef(false);

  useEffect(() => {
    if (!RECORDS_COSMOS_ENABLED) {
      router.replace("/records");
    }
  }, [router]);

  useEffect(() => {
    if (reward) return;
    if (isPlayableReward(liveReward)) setReward(liveReward);
  }, [liveReward, reward]);

  // Push / タイマー終了から来て未 finish なら一度だけ確定
  useEffect(() => {
    if (autoFinishedRef.current) return;
    const s = useAppStore.getState();
    if (isPlayableReward(s.pendingStudyCompletionReward)) return;
    const canFinalize =
      s.plan?.v4Studying &&
      !s.plan.v4Finished &&
      (s.studyTimerEnded ||
        (s.isStudying && s.studyingStageBaseline != null));
    if (!canFinalize) return;
    autoFinishedRef.current = true;
    finishStudyingDay();
  }, [finishStudyingDay]);

  const goNext = useCallback(() => {
    const s = useAppStore.getState();
    s.setStudyPickupAwaitingContinue(false);
    if (s.studyPickup && isReservationPast(s.studyPickup)) {
      s.setStudyPickupReservation(null);
    }
    // 終了後はホームへ（/book-next は廃止）
    consumeStudyCompletionReward();
    resetSession();
    allowIntentionalHomeNavigation();
    router.replace(HOME_PATH);
  }, [consumeStudyCompletionReward, resetSession, router]);

  if (!RECORDS_COSMOS_ENABLED) {
    return null;
  }

  if (reward && !reward.consumed) {
    return (
      <ClosingFlow
        reward={reward}
        onComplete={() => {
          goNext();
        }}
      />
    );
  }

  return (
    <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg px-5 gap-4">
      <p className="text-sm text-muted text-center">
        {t("records.voyageEmpty")}
      </p>
      <button
        type="button"
        className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full max-w-sm py-4"
        onClick={() => router.replace("/records")}
      >
        {t("records.backToRecords")}
      </button>
    </div>
  );
}
