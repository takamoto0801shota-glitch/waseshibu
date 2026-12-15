"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { RoadmapCoachText } from "@/components/RoadmapCoachText";
import { RoadmapSubjectNotice } from "@/components/RoadmapSubjectNotice";
import { RoadmapTimeline } from "@/components/RoadmapTimeline";
import { formatTodaySubjectsSummary } from "@/components/TodaySubjectSheet";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { useForceCompleteRedirect } from "@/hooks/useForceCompleteRedirect";
import { useRequirePlan } from "@/hooks/useRequirePlan";
import { HOME_PATH } from "@/lib/onboardingGate";
import { prepareInitialRoadmapSteps } from "@/lib/preparePlanRoadmap";
import { buildRoadmap } from "@/lib/roadmapGenerator";
import {
  applySessionRoadmapDisplay,
  roadmapStepsMatchSnapshot,
  roadmapStepsNeedProgressSync,
  sameRoadmapStepIds,
  syncRoadmapStepProgress,
} from "@/lib/roadmapReorder";
import { translateMode } from "@/lib/i18n";
import { RoadmapStep } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";

export default function RoadmapPage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { locale } = useLocale();
  const plan = useAppStore((s) => s.plan);
  const profile = useAppStore((s) => s.profile);
  const todaySubjectIds = useAppStore((s) => s.todaySubjectIds);
  const subjectsDeferred = useAppStore((s) => s.subjectsDeferred);
  const todayStudyTension = useAppStore((s) => s.todayStudyTension);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const remainingSeconds = useAppStore((s) => s.remainingSeconds);
  const startSession = useAppStore((s) => s.startSession);
  const resetSession = useAppStore((s) => s.resetSession);
  const setPlanRoadmapSteps = useAppStore((s) => s.setPlanRoadmapSteps);
  const updateRoadmapStepMinutes = useAppStore((s) => s.updateRoadmapStepMinutes);

  const [steps, setSteps] = useState<RoadmapStep[]>([]);
  const [editMode, setEditMode] = useState(false);
  const aiLabelsFetchedRef = useRef(false);

  const baseSteps = useMemo(() => {
    if (!plan) return [];
    return buildRoadmap(profile, plan, {
      todaySubjectIds,
      currentBlock,
    });
  }, [plan, profile, todaySubjectIds, currentBlock, locale]);

  const planReady = useRequirePlan(HOME_PATH);

  useForceCompleteRedirect();

  useEffect(() => {
    if (!plan) {
      aiLabelsFetchedRef.current = false;
      return;
    }
    if (editMode || currentBlock) return;

    const saved = plan.roadmapSteps;
    const initialSteps = prepareInitialRoadmapSteps(
      profile,
      plan,
      todaySubjectIds,
      currentBlock
    );

    if (!saved?.length) {
      setSteps(initialSteps);
      setPlanRoadmapSteps(initialSteps);
      return;
    }

    if (sameRoadmapStepIds(saved, initialSteps)) {
      const merged = initialSteps.map((step) => {
        const prev = saved.find((s) => s.id === step.id);
        return prev ? { ...step, status: prev.status } : step;
      });
      setSteps(merged);
      setPlanRoadmapSteps(merged);
      return;
    }

    if (roadmapStepsNeedProgressSync(saved, initialSteps)) {
      setSteps(initialSteps);
      setPlanRoadmapSteps(initialSteps);
    }
  }, [
    baseSteps,
    plan,
    profile,
    todaySubjectIds,
    editMode,
    currentBlock,
    setPlanRoadmapSteps,
    locale,
  ]);

  useEffect(() => {
    aiLabelsFetchedRef.current = false;
  }, [plan?.targetStudyMinutes]);

  useEffect(() => {
    if (!plan || editMode || aiLabelsFetchedRef.current || currentBlock) return;

    const saved = plan.roadmapSteps;
    const initialSteps =
      saved?.length && sameRoadmapStepIds(saved, baseSteps)
        ? syncRoadmapStepProgress(saved, baseSteps, plan)
        : baseSteps;
    const labelFetchSnapshot = initialSteps.map((step) => ({
      id: step.id,
      minutes: step.minutes,
      label: step.label,
      status: step.status,
    }));

    aiLabelsFetchedRef.current = true;

    let cancelled = false;
    fetch("/api/roadmap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profile,
        plan: { ...plan, roadmapSteps: initialSteps },
        todaySubjectIds,
        currentBlock,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.steps || editMode) return;

        const latestSteps = useAppStore.getState().plan?.roadmapSteps;
        if (
          !latestSteps ||
          !roadmapStepsMatchSnapshot(latestSteps, labelFetchSnapshot)
        ) {
          return;
        }

        const merged = initialSteps.map((step) => {
          if (step.status !== "upcoming") return step;
          const ai = data.steps.find((s: RoadmapStep) => s.id === step.id);
          return ai ? { ...step, label: ai.label ?? step.label } : step;
        });
        setSteps(merged);
        setPlanRoadmapSteps(merged);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    baseSteps,
    plan,
    profile,
    todaySubjectIds,
    currentBlock,
    editMode,
    setPlanRoadmapSteps,
    locale,
  ]);

  const inSession = !!currentBlock;

  const displaySteps = useMemo(() => {
    if (!plan) return [];
    if (inSession && plan.roadmapSteps?.length) {
      return applySessionRoadmapDisplay(
        plan.roadmapSteps,
        plan,
        currentBlock
      );
    }
    if (plan.roadmapSteps?.length) {
      return plan.roadmapSteps;
    }
    if (steps.length > 0) return steps;
    return baseSteps;
  }, [plan, inSession, currentBlock, steps, baseSteps]);

  if (!planReady || !plan) return null;

  const handleStepsChange = (nextSteps: RoadmapStep[]) => {
    setSteps(nextSteps);
    setPlanRoadmapSteps(nextSteps);
  };

  const handleStepMinutesCommit = (stepId: string, minutes: number) => {
    updateRoadmapStepMinutes(stepId, minutes);
    const next = useAppStore.getState().plan?.roadmapSteps;
    if (next) setSteps(next);
  };

  const handleAction = () => {
    if (!inSession) {
      startSession();
      if (!useAppStore.getState().currentBlock) return;
    }
    router.replace("/session");
  };

  return (
    <div className="app-screen-shell cosmos-navy-bg overflow-y-auto px-5 pt-[max(3.25rem,calc(env(safe-area-inset-top)+2rem))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-md mx-auto">
        <header className="mb-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 mb-2">
            <span
              aria-hidden
              className="invisible sketch-border px-4 py-2 text-sm font-bold"
            >
              {t("common.edit")}
            </span>
            <h1 className="text-xl font-bold text-center">{t("plan.title")}</h1>
            <button
              type="button"
              onClick={() => setEditMode((prev) => !prev)}
              aria-pressed={editMode}
              className={`justify-self-end sketch-border px-4 py-2 text-sm font-bold transition-colors ${
                editMode
                  ? "border-primary bg-primary text-white"
                  : "border-primary text-primary bg-card"
              }`}
            >
              {editMode ? t("common.done") : t("common.edit")}
            </button>
          </div>
          <p className="text-xs text-muted text-center">
            {translateMode(plan.mode, locale)} ·{" "}
            {formatTodaySubjectsSummary(
              profile.subjects,
              plan.todaySubjectIds ?? todaySubjectIds,
              plan.subjectsDeferred ?? subjectsDeferred
            )}
          </p>
        </header>

        <div className="sketch-border bg-card px-4 py-3 mb-4 space-y-1 text-xs">
          <RoadmapCoachText
            plan={plan}
            steps={displaySteps}
            todayStudyTension={todayStudyTension}
            profile={profile}
            todaySubjectIds={todaySubjectIds}
            currentBlock={currentBlock}
            remainingSeconds={remainingSeconds}
          />
          <RoadmapSubjectNotice
            profile={profile}
            plan={plan}
            steps={displaySteps}
            todaySubjectIds={todaySubjectIds}
          />
        </div>

        {editMode && (
          <div className="roadmap-edit-hint-enter sketch-border border-primary/35 bg-primary/5 px-3.5 py-2.5 text-xs mb-4">
            <p className="font-bold text-primary">
              {t("plan.editHint1")}
              <span className="mx-1 inline-block rounded-md border border-dashed border-primary/50 bg-white/10 px-1.5 py-px font-bold tabular-nums roadmap-minute-editable">
                {t("common.minUnit", { n: 30 })}
              </span>
              {t("plan.editHint2")}
            </p>
            <p className="mt-1 text-muted">
              {t("plan.editHintDrag")}
            </p>
          </div>
        )}

        <RoadmapTimeline
          steps={displaySteps}
          editMode={editMode}
          onStepsChange={handleStepsChange}
          onStepMinutesCommit={handleStepMinutesCommit}
        />

        <button
          onClick={handleAction}
          className="sketch-btn sketch-btn-primary w-full py-4 text-lg mt-6"
        >
          {inSession ? t("common.continue") : t("common.getStarted")}
        </button>

        <button
          onClick={() => {
            resetSession();
            router.push("/study");
          }}
          className="sketch-btn w-full py-3 text-sm mt-3"
        >
          {t("common.startOver")}
        </button>
      </div>
    </div>
  );
}
