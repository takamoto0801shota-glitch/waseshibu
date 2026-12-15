"use client";

import { useMemo } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { getDaysUntilTest } from "@/lib/planGenerator";
import {
  computeStreakDays,
  countStudyDaysInLastWeek,
  daysSinceLastStudy,
  resolveRetentionTone,
} from "@/lib/streak";
import {
  buildWeekStreakBar,
  countRemainingWeekDays,
  resolveFirstUseDate,
} from "@/lib/weekStreakBar";
import { useAppStore } from "@/store/useAppStore";

/**
 * Slice 2: ホームの継続シグナル（連続・やさしい復帰・テストまでの歩み）。
 * Push は追加しない（delivery-lock / no-spam）。UI 導線のみ。
 */
export function HomeRetentionCue() {
  const { t } = useTranslation();
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const setupLockedAt = useAppStore((s) => s.setupLockedAt);
  const testDate = useAppStore((s) => s.profile.testDate);
  const studyPickup = useAppStore((s) => s.studyPickup);

  const tone = useMemo(
    () => resolveRetentionTone(dailyRecords),
    [dailyRecords]
  );
  const streakDays = useMemo(
    () => computeStreakDays(dailyRecords),
    [dailyRecords]
  );
  const weekStudyDays = useMemo(
    () => countStudyDaysInLastWeek(dailyRecords),
    [dailyRecords]
  );
  const gapDays = useMemo(
    () => daysSinceLastStudy(dailyRecords),
    [dailyRecords]
  );
  const days = useMemo(() => {
    const firstUseDate = resolveFirstUseDate({
      setupLockedAt,
      records: dailyRecords,
    });
    return buildWeekStreakBar({ firstUseDate, records: dailyRecords });
  }, [dailyRecords, setupLockedAt]);
  const remaining = countRemainingWeekDays(days);
  const daysLeft = getDaysUntilTest(testDate ?? "");
  const isReturning = tone === "returning";

  const message = (() => {
    switch (tone) {
      case "done_today":
        return streakDays > 1
          ? t("home.retentionDoneStreak", { n: streakDays })
          : t("home.retentionDoneToday");
      case "streak_open":
        return streakDays > 0
          ? t("home.retentionStreakOpen", { n: streakDays })
          : t("home.retentionSoftInvite");
      case "returning":
        return t("home.retentionReturn", {
          n: Math.max(2, gapDays ?? 2),
        });
      default:
        return t("home.retentionEmpty");
    }
  })();

  const focusPickup = () => {
    const el = document.querySelector(".pickup-card");
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("pickup-card--cue-flash");
      if (isReturning) {
        el.classList.add("pickup-card--cue-flash-strong");
      }
      window.setTimeout(() => {
        el.classList.remove("pickup-card--cue-flash");
        el.classList.remove("pickup-card--cue-flash-strong");
      }, isReturning ? 1800 : 1200);
      // 予約カード内の時刻行へフォーカスを寄せ、復帰の次の一手を明確にする
      const timeRow = el.querySelector(".pickup-card__row");
      if (timeRow instanceof HTMLElement) {
        window.setTimeout(() => {
          timeRow.focus({ preventScroll: true });
        }, 350);
      }
    }
  };

  const showBookCta =
    tone === "returning" || tone === "streak_open" || tone === "empty";
  const hasBooking = Boolean(studyPickup);

  return (
    <section
      className={`home-retention-cue${
        isReturning ? " home-retention-cue--returning" : ""
      }`}
      aria-label={t("home.retentionAria")}
    >
      <div className="home-retention-cue__head">
        <p className="home-retention-cue__eyebrow">
          {t("complete.weekStreakTitle")}
        </p>
        <p className="home-retention-cue__status">
          {remaining === 0
            ? t("complete.weekStreakComplete")
            : t("complete.weekStreakHint", { n: remaining })}
        </p>
      </div>

      <div
        className="home-retention-cue__dots"
        role="list"
        aria-label={t("complete.weekStreakAria")}
      >
        {days.map((day) => (
          <div
            key={day.date}
            role="listitem"
            className={`home-retention-cue__day${
              day.done ? " home-retention-cue__day--done" : ""
            }${day.isToday ? " home-retention-cue__day--today" : ""}`}
            title={t(`complete.weekdays.${day.weekdayKey}`)}
          >
            <span className="home-retention-cue__weekday">
              {t(`complete.weekdays.${day.weekdayKey}`)}
            </span>
            <span className="home-retention-cue__mark" aria-hidden>
              {day.done ? "✓" : "·"}
            </span>
          </div>
        ))}
      </div>

      <p className="home-retention-cue__message">{message}</p>

      {isReturning ? (
        <p className="home-retention-cue__return-hint">
          {t("home.retentionReturnHint")}
        </p>
      ) : null}

      {daysLeft != null && daysLeft >= 0 ? (
        <p className="home-retention-cue__test">
          {t("home.retentionTestPace", {
            left: daysLeft,
            week: weekStudyDays,
          })}
        </p>
      ) : null}

      {showBookCta ? (
        <button
          type="button"
          className={`home-retention-cue__cta v4-btn-tap${
            isReturning ? " home-retention-cue__cta--return" : ""
          }`}
          onClick={focusPickup}
        >
          {hasBooking
            ? t("home.retentionCtaBooked")
            : isReturning
              ? t("home.retentionCtaReturn")
              : t("home.retentionCtaBook")}
        </button>
      ) : null}
    </section>
  );
}
