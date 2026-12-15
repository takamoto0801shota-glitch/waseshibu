"use client";

import { useMemo } from "react";
import { HomeTodayRecords } from "@/components/HomeTodayRecords";
import { RecordsCosmosBoard } from "@/components/records/RecordsCosmosBoard";
import { useTranslation } from "@/components/LocaleProvider";
import { todayStrJST } from "@/lib/dateUtils";
import { useAppStore } from "@/store/useAppStore";

export default function RecordsPage() {
  const { t } = useTranslation();
  const dailyRecords = useAppStore((s) => s.dailyRecords);

  const sorted = useMemo(
    () =>
      [...dailyRecords].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [dailyRecords]
  );

  const today = todayStrJST();

  return (
    <div className="page-shell-scroll cosmos-navy-bg">
      <main className="page-shell-scroll__main max-w-md mx-auto w-full px-5 pt-[max(4.75rem,calc(env(safe-area-inset-top)+3.75rem))] pb-6">
        <h1 className="text-2xl font-extrabold tracking-tight mb-5">
          {t("common.records")}
        </h1>

        <HomeTodayRecords />

        <div className="mt-6">
          <RecordsCosmosBoard />
        </div>

        <section className="mt-6" aria-label={t("records.history")}>
          <h2 className="text-sm font-bold text-muted mb-3">
            {t("records.history")}
          </h2>
          {sorted.length === 0 ? (
            <p className="text-sm text-muted/85 leading-relaxed">
              {t("records.empty")}
            </p>
          ) : (
            <ul className="records-list">
              {sorted.map((record) => (
                <li key={record.date} className="records-list__item">
                  <div>
                    <p className="records-list__date">
                      {record.date === today
                        ? t("records.today")
                        : record.date}
                    </p>
                    <p className="records-list__meta text-muted">
                      {record.desireLabel}
                    </p>
                  </div>
                  <div className="records-list__stats">
                    <span>
                      {t("common.study")} {record.studyMinutes}
                      {t("common.min")}
                    </span>
                    <span>
                      {t("common.free")} {record.unlockedMinutes}
                      {t("common.min")}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
