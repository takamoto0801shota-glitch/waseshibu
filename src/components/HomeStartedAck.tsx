"use client";

import { useMemo } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { todayStrLocal } from "@/lib/studyPickup";
import {
  formatStudyStartClock,
  studyStartsForDate,
} from "@/lib/studyStarts";
import { useAppStore } from "@/store/useAppStore";

const SHOW_MAX = 2;

/** 「始めた」直後の着地。今日始めた内容をホームに残す。 */
export function HomeStartedAck() {
  const { t } = useTranslation();
  const studyStarts = useAppStore((s) => s.studyStarts);
  const today = todayStrLocal();

  const todayStarts = useMemo(
    () => studyStartsForDate(studyStarts, today),
    [studyStarts, today]
  );

  if (todayStarts.length === 0) return null;

  const shown = todayStarts.slice(0, SHOW_MAX);
  const hiddenCount = todayStarts.length - shown.length;

  return (
    <section className="home-started-ack" aria-label={t("home.startedAckTitle")}>
      <h2 className="home-started-ack__title">{t("home.startedAckTitle")}</h2>
      <ul className="home-started-ack__list">
        {shown.map((row) => (
          <li key={row.id} className="home-started-ack__line">
            {t("home.startedAckLine", {
              time: formatStudyStartClock(row.startedAt),
              content: row.content || t("records.startedFallback"),
            })}
          </li>
        ))}
      </ul>
      {hiddenCount > 0 ? (
        <p className="home-started-ack__more">
          {t("home.startedAckMore", { n: hiddenCount })}
        </p>
      ) : null}
    </section>
  );
}
