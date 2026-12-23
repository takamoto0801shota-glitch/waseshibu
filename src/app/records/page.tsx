"use client";

import { useMemo } from "react";
import { HomeTodayRecords } from "@/components/HomeTodayRecords";
import { RecordsCosmosBoard } from "@/components/records/RecordsCosmosBoard";
import { useAuth } from "@/components/AuthProvider";
import { useTranslation } from "@/components/LocaleProvider";
import { todayStrLocal } from "@/lib/studyPickup";
import { formatStudyStartClock } from "@/lib/studyStarts";
import { useAppStore } from "@/store/useAppStore";

export default function RecordsPage() {
  const { t } = useTranslation();
  const { isGuest } = useAuth();
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const studyStarts = useAppStore((s) => s.studyStarts);

  const today = todayStrLocal();

  const history = useMemo(() => {
    const dates = new Set<string>();
    for (const record of dailyRecords) dates.add(record.date);
    for (const start of studyStarts) dates.add(start.date);
    return Array.from(dates)
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
      .map((date) => ({
        date,
        record: dailyRecords.find((r) => r.date === date) ?? null,
        starts: studyStarts
          .filter((s) => s.date === date)
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
      }));
  }, [dailyRecords, studyStarts]);

  return (
    <div className="page-shell-scroll cosmos-navy-bg">
      <main className="page-shell-scroll__main max-w-md mx-auto w-full px-5 pt-[max(4.75rem,calc(env(safe-area-inset-top)+3.75rem))] pb-6">
        <h1 className="text-2xl font-extrabold tracking-tight mb-5">
          {t("common.records")}
        </h1>

        <HomeTodayRecords />

        {isGuest ? (
          <p className="mt-3 text-xs text-muted/80 leading-relaxed">
            {t("records.guestNote")}
          </p>
        ) : null}

        <div className="mt-6">
          <RecordsCosmosBoard />
        </div>

        <section className="mt-6" aria-label={t("records.history")}>
          <h2 className="text-sm font-bold text-muted mb-3">
            {t("records.history")}
          </h2>
          {history.length === 0 ? (
            <p className="text-sm text-muted/85 leading-relaxed">
              {t("records.empty")}
            </p>
          ) : (
            <ul className="records-list">
              {history.map((entry) => (
                <li key={entry.date} className="records-list__item records-list__item--stack">
                  <div>
                    <p className="records-list__date">
                      {entry.date === today
                        ? t("records.today")
                        : entry.date}
                    </p>
                    {entry.starts.map((row) => (
                      <p key={row.id} className="records-list__meta text-muted">
                        {t("records.startedLine", {
                          time: formatStudyStartClock(row.startedAt),
                          content: row.content || t("records.startedFallback"),
                        })}
                      </p>
                    ))}
                    {entry.record?.desireLabel ? (
                      <p className="records-list__meta text-muted">
                        {entry.record.desireLabel}
                      </p>
                    ) : null}
                  </div>
                  {entry.record &&
                  (entry.record.studyMinutes > 0 ||
                    entry.record.unlockedMinutes > 0) ? (
                    <div className="records-list__stats">
                      {entry.record.studyMinutes > 0 ? (
                        <span>
                          {t("common.study")} {entry.record.studyMinutes}
                          {t("common.min")}
                        </span>
                      ) : null}
                      {entry.record.unlockedMinutes > 0 ? (
                        <span>
                          {t("common.free")} {entry.record.unlockedMinutes}
                          {t("common.min")}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
