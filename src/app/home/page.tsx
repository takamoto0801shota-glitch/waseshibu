"use client";

import { useEffect, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { AstrofocusHomeHeader } from "@/components/AstrofocusHomeHeader";
import { EnablePushCard } from "@/components/EnablePushCard";
import { StudyPickupGauge } from "@/components/StudyPickupGauge";
import { HomeTestDateBanner } from "@/components/HomeTestDateBanner";
import { HomeRetentionCue } from "@/components/HomeRetentionCue";
import { HomeChoiceCard } from "@/components/HomeChoiceCard";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppAccess } from "@/hooks/useAppAccess";
import {
  COSMOS_UI_ENABLED,
  RECORDS_COSMOS_ENABLED,
} from "@/lib/cosmos/uiEnabled";
import { SETUP_PUSH_PATH, resolvePreSetupPath } from "@/lib/onboardingGate";
import { isOpenEndedPlan } from "@/lib/openEndedPlan";
import { isRouteFinished } from "@/lib/routeComplete";
import { isV4StudyingPlan } from "@/lib/v4Session";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

export default function HomePage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { user, isGuest, loading, appReady, canUseApp } = useAppAccess();
  const beginRestFirstBreakFromHome = useAppStore(
    (s) => s.beginRestFirstBreakFromHome
  );
  const [needsPushSetup, setNeedsPushSetup] = useState(false);

  useEffect(() => {
    if (typeof Notification === "undefined") {
      setNeedsPushSetup(true);
      return;
    }
    setNeedsPushSetup(Notification.permission !== "granted");
  }, []);

  useEffect(() => {
    if (loading || !appReady) return;
    if (isGuest) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!canUseApp) {
      router.replace(resolvePreSetupPath(user.uid));
    }
  }, [loading, appReady, isGuest, user, canUseApp, router]);

  useEffect(() => {
    if (loading || !appReady) return;
    const state = useAppStore.getState();
    if (
      state.currentBlock ||
      state.routeExtensionSession ||
      state.isStudying ||
      state.freeTimeAwaitingContinue ||
      state.restFirstPath
    ) {
      return;
    }
    // 未消費リワードがあるならクロージング／宇宙記録へ
    if (
      state.pendingStudyCompletionReward &&
      !state.pendingStudyCompletionReward.consumed
    ) {
      router.replace(
        !COSMOS_UI_ENABLED && RECORDS_COSMOS_ENABLED
          ? "/records/voyage"
          : "/complete"
      );
      return;
    }
    const activePlan = state.plan;
    if (!activePlan) return;
    if (isV4StudyingPlan(activePlan)) return;
    if (isOpenEndedPlan(activePlan) && !activePlan.openEndedFinished) return;
    if (isRouteFinished(activePlan)) {
      state.resetSession();
    }
  }, [loading, appReady, router]);

  if (loading || !appReady || (!isGuest && !canUseApp)) {
    return <LoadingScreen />;
  }

  return (
    <div className="home-shell cosmos-navy-bg">
      <AstrofocusHomeHeader />

      <main className="home-shell__main">
        <HomeTestDateBanner />
        <HomeRetentionCue />
        <StudyPickupGauge />

        {!isGuest && user && needsPushSetup ? (
          <div className="mb-4">
            <EnablePushCard />
            <button
              type="button"
              onClick={() => router.push(SETUP_PUSH_PATH)}
              className="mt-2 w-full text-center text-xs text-muted underline-offset-2 hover:underline"
            >
              {t("push.a2hsTitle")}
            </button>
          </div>
        ) : null}

        <div className="home-choice-stack">
          <HomeChoiceCard
            variant="rest"
            emoji="☕"
            title={t("home.breakFirst")}
            description={t("home.breakFirstDesc")}
            onClick={() => {
              beginRestFirstBreakFromHome();
              router.replace("/break");
            }}
          />
          {/*
            保存: 「もう勉強」ホーム導線（2026-12 方向転換で非表示）。
            復元時は下を有効化し、useAppStore の setRestFirstPath を再取得すること。
            i18n: home.studyNow / home.studyNowDesc（ja・en とも残置）

          <HomeChoiceCard
            variant="study"
            emoji="📖"
            title={t("home.studyNow")}
            description={t("home.studyNowDesc")}
            onClick={() => {
              setRestFirstPath(false);
              router.push("/study");
            }}
          />
          */}
        </div>
      </main>
    </div>
  );
}
