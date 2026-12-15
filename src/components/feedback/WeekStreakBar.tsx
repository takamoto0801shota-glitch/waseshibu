"use client";

import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import {
  playStreakCheckChime,
  triggerStreakSparkConfetti,
} from "@/lib/feedback/dayCompleteFanfare";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import {
  buildWeekStreakBar,
  countRemainingWeekDays,
  groupCompletedRuns,
  resolveFirstUseDate,
  type WeekStreakDay,
} from "@/lib/weekStreakBar";
import type { DailyRecord } from "@/lib/types";

interface WeekStreakBarProps {
  records: DailyRecord[];
  setupLockedAt?: string | null;
  /** 勉強終了直後は今日を完了扱いにする */
  forceTodayDone?: boolean;
  /** Day Complete で今日のマスを「点灯」演出する */
  celebrateToday?: boolean;
  className?: string;
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" className="week-streak-bar__check" aria-hidden>
      <path
        d="M6 12.2l3.8 3.8L18 8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GoalStarIcon({ lit }: { lit: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`week-streak-bar__star${lit ? " week-streak-bar__star--lit" : ""}`}
      aria-hidden
    >
      <path
        d="M12 3.2l2.1 5.3 5.7.4-4.4 3.7 1.4 5.5L12 15.4 7.2 18.1l1.4-5.5-4.4-3.7 5.7-.4L12 3.2z"
        fill="currentColor"
      />
    </svg>
  );
}

function DayMark({ day }: { day: WeekStreakDay }) {
  if (day.done && day.isGoal) return <GoalStarIcon lit />;
  if (day.done) return <CheckIcon />;
  if (day.isGoal) return <GoalStarIcon lit={false} />;
  return <span className="week-streak-bar__dot" />;
}

export function WeekStreakBar({
  records,
  setupLockedAt = null,
  forceTodayDone = false,
  celebrateToday = false,
  className = "",
}: WeekStreakBarProps) {
  const { t } = useTranslation();
  const celebratedOnce = useRef(false);
  const days = useMemo(() => {
    const firstUseDate = resolveFirstUseDate({ setupLockedAt, records });
    return buildWeekStreakBar({
      firstUseDate,
      records,
      forceTodayDone,
    });
  }, [records, setupLockedAt, forceTodayDone]);
  const runs = useMemo(() => groupCompletedRuns(days), [days]);
  const remaining = countRemainingWeekDays(days);
  const weekComplete = remaining === 0 && days.some((d) => d.done);
  const todayDone = days.some((d) => d.isToday && d.done);

  useEffect(() => {
    if (!celebrateToday || !todayDone || celebratedOnce.current) return;
    celebratedOnce.current = true;
    const timer = window.setTimeout(() => {
      playStreakCheckChime();
      triggerStreakSparkConfetti();
      emitTapFeedback("reward");
    }, 180);
    return () => window.clearTimeout(timer);
  }, [celebrateToday, todayDone]);

  return (
    <div
      className={`week-streak-bar${className ? ` ${className}` : ""}${
        celebrateToday && todayDone ? " week-streak-bar--celebrate" : ""
      }`}
      role="group"
      aria-label={t("complete.weekStreakAria")}
    >
      <div className="week-streak-bar__head">
        <p className="week-streak-bar__eyebrow">{t("complete.weekStreakTitle")}</p>
        <p className="week-streak-bar__status">
          {celebrateToday && todayDone
            ? t("complete.weekStreakTodayLit")
            : weekComplete
              ? t("complete.weekStreakComplete")
              : t("complete.weekStreakHint", { n: remaining })}
        </p>
      </div>

      <div className="week-streak-bar__track" role="list">
        {days.map((day, i) => (
          <span
            key={`label-${day.date}`}
            className={`week-streak-bar__label${
              day.isToday ? " week-streak-bar__label--today" : ""
            }${day.done ? " week-streak-bar__label--done" : ""}`}
            style={{ gridColumn: i + 1, gridRow: 1 }}
          >
            {t(`complete.weekdays.${day.weekdayKey}`)}
          </span>
        ))}

        {runs.map((run) => (
          <span
            key={`run-${run.start}-${run.end}`}
            className="week-streak-bar__capsule"
            style={{
              gridColumn: `${run.start + 1} / ${run.end + 2}`,
              gridRow: 2,
            }}
            aria-hidden
          />
        ))}

        {days.map((day, i) => (
          <div
            key={day.date}
            role="listitem"
            className={`week-streak-bar__slot${
              day.isToday ? " week-streak-bar__slot--today" : ""
            }${day.done ? " week-streak-bar__slot--done" : ""}${
              day.isGoal ? " week-streak-bar__slot--goal" : ""
            }${
              celebrateToday && day.isToday && day.done
                ? " week-streak-bar__slot--pop"
                : ""
            }`}
            style={{ gridColumn: i + 1, gridRow: 2 }}
          >
            <DayMark day={day} />
          </div>
        ))}
      </div>
    </div>
  );
}
