"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { AgePicker } from "@/components/AgePicker";
import { useTranslation } from "@/components/LocaleProvider";
import { SubjectSelector } from "@/components/SubjectSelector";
import { SubjectStrengthPicker } from "@/components/SubjectStrengthPicker";
import { hasValidAge } from "@/lib/age";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { SubjectConfig } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import {
  hasSetupInfo,
  hasSeenPushPrompt,
  lockSetupPermanently,
  resolvePostSetupPath,
  SETUP_PUSH_PATH,
} from "@/lib/onboardingGate";
import { persistAndSyncSetup } from "@/lib/setupPersistence";
import { useAppStore } from "@/store/useAppStore";

const STEP_KEYS = [
  "onboarding.stepAge",
  "onboarding.stepSubjects",
  "onboarding.stepStrength",
] as const;

function isForceOnboardingReset(searchParams: URLSearchParams): boolean {
  return searchParams.get("force") === "1";
}

export default function OnboardingPage() {
  const router = useAppRouter();
  const searchParams = useSearchParams();
  const { t } = useTranslation();
  const { user, loading, saveCloudState } = useAuth();
  const profile = useAppStore((s) => s.profile);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const forceReset = isForceOnboardingReset(searchParams);

  const [step, setStep] = useState(0);
  const [age, setAge] = useState<number | null>(null);
  const [subjects, setSubjects] = useState<SubjectConfig[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    const forced =
      forceReset ||
      (typeof window !== "undefined" &&
        isForceOnboardingReset(new URLSearchParams(window.location.search)));
    if (!forced && hasSetupInfo(profile)) {
      router.replace(resolvePostSetupPath(useAppStore.getState()));
    }
  }, [loading, user, profile, router, forceReset]);

  const handleComplete = async () => {
    if (!hasValidAge(age) || subjects.length < 1) return;
    setSaving(true);
    setSaveError("");
    try {
      completeOnboarding({
        age: age!,
        subjects,
        testDate: "",
      });
      if (user) {
        lockSetupPermanently(user.uid);
        await persistAndSyncSetup(user.uid);
      }
      try {
        await saveCloudState();
      } catch {
        if (user) await persistAndSyncSetup(user.uid);
      }
      // 通知案内は登録直後が本線。未実施ならここで救済、済みなら Big Bang / ホーム
      // 通知未許可ならホーム追加＋通知オンを優先（太陽紹介はしない）
      const needsNotify =
        typeof Notification !== "undefined" &&
        Notification.permission !== "granted";
      if (user && (!hasSeenPushPrompt(user.uid) || needsNotify)) {
        router.replace(SETUP_PUSH_PATH);
      } else {
        router.replace(resolvePostSetupPath(useAppStore.getState()));
      }
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : t("common.saveFailed");
      setSaveError(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user) {
    return null;
  }

  const canNext =
    step === 0
      ? hasValidAge(age)
      : step === 1
        ? subjects.length >= 1
        : true;

  const progressPercent = ((step + 1) / STEP_KEYS.length) * 100;

  return (
    <div className="app-screen-shell cosmos-navy-bg overflow-y-auto px-5 pt-[max(2.5rem,calc(env(safe-area-inset-top)+1.5rem))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-md mx-auto">
        <header className="mb-6 text-center">
          <p className="text-xs font-bold tracking-[0.14em] text-muted mb-1">
            {t("onboarding.setupEyebrow")}
          </p>
          <h1 className="text-2xl font-bold mb-1">
            <span className="v4-title-gradient">{t("onboarding.setup")}</span>
          </h1>
          <p className="text-sm text-muted/80">
            {t("onboarding.stepLabel", {
              step: step + 1,
              total: STEP_KEYS.length,
              name: t(STEP_KEYS[step]),
            })}
          </p>
        </header>

        <div className="v4-onboarding-progress-track mb-5">
          <div
            className="v4-onboarding-progress-fill"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="v4-hero-card v4-hero-card--study px-5 py-6 mb-6 min-h-[20rem]">
          {step === 0 && (
            <div>
              <h2 className="text-lg font-bold mb-1 v4-timer-gradient">
                {t("onboarding.chooseAge")}
              </h2>
              <p className="text-xs text-muted mb-5 leading-relaxed">
                {t("onboarding.chooseAgeHint")}
              </p>
              <AgePicker value={age} onChange={setAge} />
            </div>
          )}

          {step === 1 && (
            <div>
              <h2 className="text-lg font-bold mb-1 v4-timer-gradient">
                {t("onboarding.subjectsTitle")}
              </h2>
              <p className="text-xs text-muted mb-4 leading-relaxed">
                {t("onboarding.subjectsHint")}
              </p>
              <SubjectSelector subjects={subjects} onChange={setSubjects} />
            </div>
          )}

          {step === 2 && (
            <div>
              <h2 className="text-lg font-bold mb-1 v4-timer-gradient">
                {t("onboarding.strengthTitle")}
              </h2>
              <p className="text-xs text-muted mb-5 leading-relaxed">
                {t("onboarding.strengthHint")}
              </p>
              <SubjectStrengthPicker subjects={subjects} onChange={setSubjects} />
            </div>
          )}
        </div>

        {saveError ? (
          <p className="text-xs text-red-600 mb-4 px-1">{saveError}</p>
        ) : null}

        <div className="flex gap-3">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => {
                emitTapFeedback("light");
                setStep((s) => s - 1);
              }}
              className="v4-btn-tap sketch-border flex-1 py-3.5 text-sm font-semibold text-muted bg-white/10 rounded-full"
            >
              {t("common.back")}
            </button>
          ) : null}
          {step < 2 ? (
            <button
              type="button"
              onClick={() => {
                emitTapFeedback("study");
                setStep((s) => s + 1);
              }}
              disabled={!canNext}
              className="v4-btn-gradient-study v4-btn-tap flex-1 py-3.5 text-sm font-bold disabled:opacity-50"
            >
              {t("common.next")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                emitTapFeedback("study");
                handleComplete();
              }}
              disabled={subjects.length < 1 || saving}
              className="v4-btn-gradient-study v4-btn-tap flex-1 py-3.5 text-sm font-bold disabled:opacity-50"
            >
              {saving ? t("common.saving") : t("common.getStartedArrow")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
