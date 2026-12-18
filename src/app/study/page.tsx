"use client";

import { useEffect } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { RecordsCosmosBoard } from "@/components/records/RecordsCosmosBoard";
import { LoadingScreen } from "@/components/LoadingScreen";
import { SessionFlowChip } from "@/components/SessionFlowChip";
import { BreakAfterTasksCard } from "@/components/BreakAfterTasksCard";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppAccess } from "@/hooks/useAppAccess";
import { useAuth } from "@/components/AuthProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { ONBOARDING_PATH } from "@/lib/onboardingGate";
import "@/app/cosmos-planet.css";

/**
 * 勉強セットアップ。
 * 「時間をはかる」（勉強中UI）は一旦閉じ、準備の確認＋ホーム戻りのみ。
 */
export default function StudySetupPage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { isGuest, loading, appReady, canUseApp } = useAppAccess();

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

  if (loading || !appReady || (!isGuest && !canUseApp)) {
    return <LoadingScreen />;
  }

  return (
    <div className="app-screen-shell cosmos-navy-bg">
      <SessionFlowChip>{t("study.chip")}</SessionFlowChip>

      <main className="flex-1 flex flex-col max-w-md mx-auto w-full px-5 min-h-0 overflow-hidden">
        <div className="study-setup-stack mt-8 flex flex-col gap-4 pb-4">
          <RecordsCosmosBoard />
          <BreakAfterTasksCard visibleRows={2} />
        </div>
      </main>

      <div className="app-screen-footer">
        <button
          type="button"
          onClick={() => {
            emitTapFeedback("light");
            router.replace("/home");
          }}
          className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full h-14 text-lg font-bold"
        >
          {t("common.backToHome")}
        </button>
      </div>
    </div>
  );
}
