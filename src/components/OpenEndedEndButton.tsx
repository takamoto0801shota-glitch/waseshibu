"use client";

import { useAppRouter } from "@/hooks/useAppRouter";
import { useTranslation } from "@/components/LocaleProvider";
import { isOpenEndedPlan } from "@/lib/openEndedPlan";
import { useAppStore } from "@/store/useAppStore";

export function OpenEndedEndButton({ className = "" }: { className?: string }) {
  const router = useAppRouter();
  const { t } = useTranslation();
  const plan = useAppStore((s) => s.plan);
  const finishOpenEndedSession = useAppStore((s) => s.finishOpenEndedSession);
  const addDailyRecord = useAppStore((s) => s.addDailyRecord);

  if (!isOpenEndedPlan(plan)) return null;

  const handleEnd = () => {
    if (!plan) return;
    finishOpenEndedSession();
    const finalized = useAppStore.getState().plan;
    if (!finalized) return;
    addDailyRecord(
      finalized.studyDoneMinutes,
      finalized.rewardDoneMinutes,
      t("common.freeTime")
    );
    router.replace("/complete");
  };

  return (
    <button
      type="button"
      onClick={handleEnd}
      className={`sketch-btn w-full py-3.5 text-sm font-bold border-reward text-reward ${className}`}
    >
      {t("common.end")}
    </button>
  );
}
