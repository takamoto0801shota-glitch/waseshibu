"use client";

import { useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { EnablePushCard } from "@/components/EnablePushCard";
import { LocaleToggleButton } from "@/components/LocaleToggleButton";
import { useTranslation } from "@/components/LocaleProvider";
import { SubjectSelector } from "@/components/SubjectSelector";
import { TestDatePicker } from "@/components/TestDatePicker";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import {
  formatAge,
  translateGrade,
  translateSubject,
} from "@/lib/i18n/catalog";
import { getDaysUntilTest } from "@/lib/planGenerator";
import { SubjectConfig } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import { clearSetupLock, ONBOARDING_PATH } from "@/lib/onboardingGate";
import { useAppStore } from "@/store/useAppStore";

export default function MyPage() {
  const router = useAppRouter();
  const { t, locale } = useTranslation();
  const { user, isGuest, signOut, saveCloudState } = useAuth();
  const uid = user?.uid;
  const profile = useAppStore((s) => s.profile);
  const setTestDate = useAppStore((s) => s.setTestDate);
  const setSubjects = useAppStore((s) => s.setSubjects);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SubjectConfig[]>(profile.subjects);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");

  const daysLeft = getDaysUntilTest(profile.testDate);

  const handleReset = async () => {
    if (!uid) {
      setResetError(t("common.loginRequired"));
      return;
    }

    setResetting(true);
    setResetError("");
    try {
      const { dailyRecords, todayMinutes, studyStarts } = useAppStore.getState();
      clearSetupLock(uid);
      useAppStore.getState().resetAll();
      useAppStore.setState({ dailyRecords, todayMinutes, studyStarts });
      await saveCloudState({ allowOnboardingReset: true });
      router.replace(`${ONBOARDING_PATH}?force=1`);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : t("common.resetFailed");
      setResetError(message);
    } finally {
      setResetting(false);
    }
  };

  const startEdit = () => {
    setDraft(profile.subjects.map((s) => ({ ...s, units: [...s.units] })));
    setEditing(true);
  };

  const saveSubjects = async () => {
    setSubjects(draft);
    setEditing(false);
    if (uid) {
      try {
        await saveCloudState();
      } catch {
        /* local persistence handled by AuthProvider */
      }
    }
  };

  const profileAgeLabel =
    profile.age != null
      ? formatAge(profile.age, locale)
      : profile.grade
        ? translateGrade(profile.grade, locale)
        : "";

  return (
    <div className="page-shell-scroll cosmos-navy-bg">
      <main className="page-shell-scroll__main max-w-md mx-auto px-5 pt-[max(4.75rem,calc(env(safe-area-inset-top)+3.75rem))] pb-6">
        <header className="mb-6">
          <p className="text-xs font-bold tracking-[0.14em] text-muted mb-1">
            MY PAGE
          </p>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold min-w-0">
              <span className="v4-title-gradient">{t("mypage.title")}</span>
            </h1>
            <LocaleToggleButton />
          </div>
        </header>

        {isGuest ? (
          <div className="v4-hero-card px-4 py-5 mb-5 text-center">
            <p className="text-sm font-bold mb-2">{t("mypage.guestTitle")}</p>
            <p className="text-xs text-muted leading-relaxed mb-4 whitespace-pre-line">
              {t("mypage.guestDesc")}
            </p>
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="v4-btn-gradient-study v4-btn-tap w-full py-3 text-sm font-bold"
            >
              {t("login.signInWithGoogle")}
            </button>
          </div>
        ) : user ? (
          <div className="v4-hero-card px-4 py-4 mb-5 flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full v4-home-choice-icon--study text-lg font-bold text-primary">
              {(user.displayName || "U").charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold truncate">{user.displayName}</p>
              <p className="text-xs text-muted truncate">{user.email}</p>
            </div>
          </div>
        ) : null}

        {!isGuest && profileAgeLabel ? (
          <div className="v4-hero-card px-4 py-4 mb-5">
            <p className="text-[0.65rem] font-bold text-muted tracking-[0.12em] mb-1">
              {profile.age != null ? t("common.age") : t("common.grade")}
            </p>
            <p className="text-sm font-bold">{profileAgeLabel}</p>
          </div>
        ) : null}

        {!isGuest ? (
          <>
            <EnablePushCard />

            <p className="text-sm font-bold mb-3 px-0.5">{t("common.settings")}</p>
            <div className="v4-hero-card px-4 py-4 mb-5 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-bold text-muted tracking-[0.1em]">
                    {t("mypage.testDate")}
                  </p>
                  {profile.testDate && daysLeft !== null ? (
                    <span className="v4-chip text-[0.65rem] py-0.5">
                      {t("common.daysLeft", { n: daysLeft })}
                    </span>
                  ) : (
                    <p className="text-[10px] text-muted">{t("common.notSet")}</p>
                  )}
                </div>
                <TestDatePicker
                  compact
                  value={profile.testDate}
                  onChange={setTestDate}
                  onSkip={() => setTestDate("")}
                />
              </div>
            </div>

            <div className="flex items-center justify-between mb-3 px-0.5">
              <p className="text-sm font-bold">{t("mypage.registeredSubjects")}</p>
              {!editing ? (
                <button
                  type="button"
                  onClick={() => {
                    emitTapFeedback("light");
                    startEdit();
                  }}
                  className="text-xs font-bold v4-timer-gradient"
                >
                  {t("common.edit")}
                </button>
              ) : null}
            </div>

            {editing ? (
              <div className="v4-hero-card px-3 py-4 mb-5">
                <SubjectSelector subjects={draft} onChange={setDraft} />
                <div className="flex gap-3 mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      emitTapFeedback("light");
                      setEditing(false);
                    }}
                    className="v4-btn-tap sketch-border flex-1 py-3 text-sm font-semibold text-muted bg-white/10 rounded-full"
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      emitTapFeedback("study");
                      saveSubjects();
                    }}
                    disabled={draft.length === 0}
                    className="v4-btn-gradient-study v4-btn-tap flex-1 py-3 text-sm font-bold disabled:opacity-50"
                  >
                    {t("common.save")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="v4-hero-card px-4 py-5 mb-5">
                <div className="flex flex-wrap gap-2">
                  {profile.subjects.map((s) => (
                    <span key={s.id} className="v4-chip text-xs">
                      {translateSubject(s.name, locale)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  emitTapFeedback("light");
                  handleReset();
                }}
                disabled={resetting}
                className="v4-btn-tap sketch-border w-full py-3.5 text-sm font-semibold text-muted bg-white/10 rounded-full disabled:opacity-50"
              >
                {resetting ? t("common.resetting") : t("mypage.redoSetup")}
              </button>
              {resetError ? (
                <p className="text-xs text-red-600 px-1">{resetError}</p>
              ) : null}
            </div>
          </>
        ) : null}

        <div className="flex flex-col gap-3 mt-3">
          <button
            type="button"
            onClick={async () => {
              emitTapFeedback("light");
              await signOut();
              router.replace("/login");
            }}
            className="v4-btn-tap w-full py-3.5 text-sm font-semibold text-muted"
          >
            {isGuest ? t("mypage.backToLogin") : t("mypage.signOut")}
          </button>
        </div>
      </main>
    </div>
  );
}
