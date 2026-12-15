"use client";

import { useMemo } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { countCompletedBodies } from "@/lib/cosmos/progress";
import { COSMOS_UI_ENABLED } from "@/lib/cosmos/uiEnabled";
import { todayStrJST } from "@/lib/dateUtils";
import { computeStreakDays } from "@/lib/streak";
import { useAppStore } from "@/store/useAppStore";

/** ホーム：今日の記録（連続・集中・完成惑星） */
export function HomeTodayRecords() {
  const { t } = useTranslation();
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const plan = useAppStore((s) => s.plan);
  const cosmos = useAppStore((s) => s.cosmos);

  const streakDays = useMemo(
    () => computeStreakDays(dailyRecords),
    [dailyRecords]
  );

  const focusMinutes = useMemo(() => {
    const today = todayStrJST();
    const fromRecord =
      dailyRecords.find((r) => r.date === today)?.studyMinutes ?? 0;
    const fromPlan = plan?.studyDoneMinutes ?? 0;
    return Math.max(fromRecord, fromPlan);
  }, [dailyRecords, plan?.studyDoneMinutes]);

  const completedPlanets = useMemo(
    () => countCompletedBodies(cosmos),
    [cosmos]
  );

  const items = [
    {
      key: "streak",
      icon: "🔥",
      label: t("home.statStreak"),
      value: t("home.statDays", { n: streakDays }),
    },
    {
      key: "focus",
      icon: "⭐",
      label: t("home.statFocus"),
      value: t("home.statMinutes", { n: focusMinutes }),
    },
    ...(COSMOS_UI_ENABLED
      ? [
          {
            key: "planets",
            icon: "🪐",
            label: t("home.statPlanets"),
            value: t("home.statCount", { n: completedPlanets }),
          },
        ]
      : []),
  ];

  return (
    <section className="home-today-records" aria-label={t("home.todayRecords")}>
      <h2 className="home-today-records__title">{t("home.todayRecords")}</h2>
      <div className="home-today-records__grid">
        {items.map((item) => (
          <div key={item.key} className="home-today-records__cell">
            <span className="home-today-records__icon" aria-hidden>
              {item.icon}
            </span>
            <p className="home-today-records__label">{item.label}</p>
            <p className="home-today-records__value">{item.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
