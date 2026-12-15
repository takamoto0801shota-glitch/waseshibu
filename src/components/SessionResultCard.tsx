"use client";

import { useMemo } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { buildSessionResultSummary } from "@/lib/sessionResultSummary";
import { useAppStore } from "@/store/useAppStore";

interface SessionResultCardProps {
  studyMinutes: number;
}

/**
 * Slice result-visibility: one-glance proof after a session
 * (minutes · streak · test pace). UI-only.
 */
export function SessionResultCard({ studyMinutes }: SessionResultCardProps) {
  const { t } = useTranslation();
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const testDate = useAppStore((s) => s.profile.testDate);

  const summary = useMemo(
    () =>
      buildSessionResultSummary({
        studyMinutes,
        dailyRecords,
        testDate,
      }),
    [studyMinutes, dailyRecords, testDate]
  );

  return (
    <section
      className="session-result-card"
      aria-label={t("sessionResult.aria")}
    >
      <p className="session-result-card__eyebrow">
        {t("sessionResult.title")}
      </p>
      <div className="session-result-card__grid">
        <div className="session-result-card__cell">
          <p className="session-result-card__value tabular-nums">
            {summary.studyMinutes}
          </p>
          <p className="session-result-card__label">
            {t("sessionResult.studyMinsLabel")}
          </p>
        </div>
        <div className="session-result-card__cell">
          <p className="session-result-card__value tabular-nums">
            {summary.streakDays}
          </p>
          <p className="session-result-card__label">
            {summary.streakDays > 0
              ? t("sessionResult.streakLabel")
              : t("sessionResult.streakNone")}
          </p>
        </div>
      </div>
      {summary.daysUntilTest != null ? (
        <p className="session-result-card__pace">
          {t("sessionResult.testPace", {
            left: summary.daysUntilTest,
            week: summary.weekStudyDays,
          })}
        </p>
      ) : (
        <p className="session-result-card__pace">
          {t("sessionResult.noTestDate")}
        </p>
      )}
    </section>
  );
}
