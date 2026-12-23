"use client";

import { useMemo } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { countCompletedBodies } from "@/lib/cosmos/progress";
import { COSMOS_UI_ENABLED } from "@/lib/cosmos/uiEnabled";
import { todayStrLocal } from "@/lib/studyPickup";
import {
  formatStudyStartClock,
  studyStartsForDate,
} from "@/lib/studyStarts";
import { useAppStore } from "@/store/useAppStore";

/** ホーム／記録：今日の記録（始めた行。0分だけの成果は出さない） */
export function HomeTodayRecords() {
  const { t } = useTranslation();
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const studyStarts = useAppStore((s) => s.studyStarts);
  const plan = useAppStore((s) => s.plan);
  const cosmos = useAppStore((s) => s.cosmos);

  const today = todayStrLocal();

  const focusMinutes = useMemo(() => {
    const fromRecord =
      dailyRecords.find((r) => r.date === today)?.studyMinutes ?? 0;
    const fromPlan = plan?.studyDoneMinutes ?? 0;
    return Math.max(fromRecord, fromPlan);
  }, [dailyRecords, plan?.studyDoneMinutes, today]);

  const todayStarts = useMemo(
    () => studyStartsForDate(studyStarts, today),
    [studyStarts, today]
  );

  const completedPlanets = useMemo(
    () => countCompletedBodies(cosmos),
    [cosmos]
  );

  const showFocus = focusMinutes > 0;

  return (
    <section className="home-today-records" aria-label={t("home.todayRecords")}>
      <h2 className="home-today-records__title">{t("home.todayRecords")}</h2>
      {todayStarts.length > 0 ? (
        <ul className="home-today-records__starts">
          {todayStarts.map((row) => (
            <li key={row.id} className="home-today-records__start">
              {t("records.startedLine", {
                time: formatStudyStartClock(row.startedAt),
                content: row.content || t("records.startedFallback"),
              })}
            </li>
          ))}
        </ul>
      ) : (
        <p className="home-today-records__empty">{t("records.empty")}</p>
      )}
      {showFocus || COSMOS_UI_ENABLED ? (
        <div className="home-today-records__grid mt-3">
          {showFocus ? (
            <div className="home-today-records__cell">
              <span className="home-today-records__icon" aria-hidden>
                ⭐
              </span>
              <p className="home-today-records__label">{t("home.statFocus")}</p>
              <p className="home-today-records__value">
                {t("home.statMinutes", { n: focusMinutes })}
              </p>
            </div>
          ) : null}
          {COSMOS_UI_ENABLED ? (
            <div className="home-today-records__cell">
              <span className="home-today-records__icon" aria-hidden>
                🪐
              </span>
              <p className="home-today-records__label">{t("home.statPlanets")}</p>
              <p className="home-today-records__value">
                {t("home.statCount", { n: completedPlanets })}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
