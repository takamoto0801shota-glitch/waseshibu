"use client";

import { useMemo } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { todayStrLocal } from "@/lib/studyPickup";
import {
  formatStudyStartClock,
  studyStartsForDate,
} from "@/lib/studyStarts";
import { useAppStore } from "@/store/useAppStore";

/** 「始めた」後のホーム着地：今日の開始行だけ控えめに表示 */
export function HomeStartedLanding() {
  const { t } = useTranslation();
  const studyStarts = useAppStore((s) => s.studyStarts);
  const today = todayStrLocal();

  const todayStarts = useMemo(
    () => studyStartsForDate(studyStarts, today),
    [studyStarts, today]
  );

  if (todayStarts.length === 0) return null;

  return (
    <section
      className="home-started-landing"
      aria-label={t("home.todayRecords")}
    >
      <h2 className="home-started-landing__title">{t("home.todayRecords")}</h2>
      <ul className="home-started-landing__list">
        {todayStarts.map((row) => (
          <li key={row.id} className="home-started-landing__item">
            {t("records.startedLine", {
              time: formatStudyStartClock(row.startedAt),
              content: row.content || t("records.startedFallback"),
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}