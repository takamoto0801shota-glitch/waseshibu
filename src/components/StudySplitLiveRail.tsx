"use client";

import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { translateSubject } from "@/lib/i18n/catalog";
import {
  resolveStudySplitSubjectLabel,
  studySplitLiveRows,
} from "@/lib/studySplit/model";
import type { StudySplitRow } from "@/lib/studySplit/types";

type SubjectOption = { id: string; name: string };

interface StudySplitLiveRailProps {
  rows: StudySplitRow[];
  nowMs: number;
  subjects: SubjectOption[];
}

/**
 * 集中シールド直下：登録済み予定の「あと何分」レール。
 * 境界は Local Notifications と同じ fireAtMs。
 */
export function StudySplitLiveRail({
  rows,
  nowMs,
  subjects,
}: StudySplitLiveRailProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();

  if (rows.length === 0) return null;

  const otherLabel = t("break.afterTasksOther");
  const live = studySplitLiveRows(rows, nowMs).filter(
    (item) => item.phase !== "done"
  );
  if (live.length === 0) return null;

  const labelFor = (row: StudySplitRow) =>
    resolveStudySplitSubjectLabel(
      row,
      subjects,
      (name) => translateSubject(name, locale),
      row.kind === "break"
        ? t("studySplit.breakLabel")
        : t("studySplit.subjectPlaceholder"),
      otherLabel
    );

  return (
    <section
      className="study-split-live-rail"
      aria-label={t("studySplit.liveRailAria")}
    >
      <p className="study-split-live-rail__eyebrow">
        {t("studySplit.liveRailEyebrow")}
      </p>
      <ul className="study-split-live-rail__list">
        {live.map((item) => {
          const label = labelFor(item.row);
          const isBreak = item.row.kind === "break";
          const timing =
            item.phase === "active"
              ? t("studySplit.liveRemaining", {
                  n: item.minutesRemainingToDo,
                })
              : t("studySplit.liveIn", { n: item.minutesUntilStart });
          const durationHint =
            item.phase === "upcoming"
              ? t("studySplit.liveDurationHint", {
                  n: item.minutesRemainingToDo,
                })
              : null;

          return (
            <li
              key={item.row.id}
              className={`study-split-live-rail__row${
                item.phase === "active"
                  ? " study-split-live-rail__row--active"
                  : ""
              }${isBreak ? " study-split-live-rail__row--break" : ""}`}
            >
              <span className="study-split-live-rail__timing tabular-nums">
                {item.phase === "active" ? (
                  <>
                    <span className="study-split-live-rail__now">
                      {t("studySplit.liveNow")}
                    </span>
                    <span className="study-split-live-rail__sep" aria-hidden>
                      ·
                    </span>
                    <span>{timing}</span>
                  </>
                ) : (
                  timing
                )}
              </span>
              <span className="study-split-live-rail__label">{label}</span>
              {durationHint ? (
                <span className="study-split-live-rail__hint">
                  {durationHint}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
