"use client";

import { useState } from "react";
import { BreakAfterTasksCard } from "@/components/BreakAfterTasksCard";
import { SessionFlowChip } from "@/components/SessionFlowChip";
import { useTranslation } from "@/components/LocaleProvider";
import { hasCompleteAfterTaskRow } from "@/lib/breakAfterTasks";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

interface RestFirstBreakCompleteViewProps {
  completedMinutes: number;
  onProceedToStudy: () => void;
  onExtend: () => void;
}

/** 自由時間が終わったあとの選択画面（/break・/session 共通） */
export function RestFirstBreakCompleteView({
  completedMinutes,
  onProceedToStudy,
  onExtend,
}: RestFirstBreakCompleteViewProps) {
  const { t } = useTranslation();
  const titleAccent = t("freeTimeComplete.titleAccent");
  const titleSuffix = t("freeTimeComplete.titleSuffix");
  const [showAfterTasksHint, setShowAfterTasksHint] = useState(false);

  return (
    <div className="app-screen-shell cosmos-navy-bg">
      <SessionFlowChip>{t("freeTimeComplete.chip")}</SessionFlowChip>

      <div className="free-time-complete-body flex flex-col flex-1 min-h-0 max-w-md mx-auto w-full px-5 overflow-y-auto">
        <div className="flex flex-col">
          <header className="text-center mb-6">
            <p className="text-xs font-bold tracking-[0.2em] mb-3 v4-timer-gradient-reward">
              FREE TIME COMPLETE
            </p>
            <h1 className="text-[1.75rem] font-bold leading-tight mb-2">
              {t("freeTimeComplete.title")}
              {titleAccent ? (
                <span className="v4-title-gradient">{titleAccent}</span>
              ) : null}
              {titleSuffix}
            </h1>
            <p className="text-sm text-muted/85 leading-relaxed mt-3 whitespace-pre-line">
              {t("freeTimeComplete.subtitle")}
            </p>
          </header>

          <div className="v4-hero-card v4-hero-card--reward v4-hero-card--pulse px-5 py-6 text-center mb-6">
            <p className="text-[0.65rem] font-bold text-muted tracking-[0.14em] mb-2">
              {t("freeTimeComplete.restedTime")}
            </p>
            <p className="text-5xl font-bold tabular-nums v4-timer-gradient-reward">
              {completedMinutes}
            </p>
            <p className="text-sm font-semibold text-muted mt-1">
              {t("common.min")}
            </p>
          </div>

          <div className="mb-2">
            <BreakAfterTasksCard />
          </div>
        </div>
      </div>

      <div className="app-screen-footer app-screen-footer--stack flex flex-col gap-3">
        <button
          type="button"
          onClick={() => {
            if (!hasCompleteAfterTaskRow()) {
              setShowAfterTasksHint(true);
              emitTapFeedback("light");
              return;
            }
            setShowAfterTasksHint(false);
            emitTapFeedback("study");
            onProceedToStudy();
          }}
          className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full h-14 text-lg font-bold"
        >
          {t("freeTimeComplete.continueStudy")}
        </button>
        {showAfterTasksHint ? (
          <p className="text-center text-[0.7rem] font-medium leading-snug text-muted/70">
            {t("study.afterTasksStartHint")}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => {
            emitTapFeedback("reward");
            onExtend();
          }}
          className="v4-btn-tap sketch-border w-full py-3.5 text-sm font-semibold text-muted bg-white/10 rounded-full"
        >
          {t("freeTimeComplete.restMore")}
        </button>
      </div>
    </div>
  );
}
