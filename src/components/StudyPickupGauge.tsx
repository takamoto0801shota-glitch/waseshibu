"use client";

import { useEffect, useMemo, useState } from "react";
import { StudyPickupContentSheet } from "@/components/StudyPickupContentSheet";
import { StudyPickupScheduleSheet } from "@/components/StudyPickupScheduleSheet";
import { StudySplitCustomizeModal } from "@/components/StudySplitCustomizeModal";
import { useAuth } from "@/components/AuthProvider";
import { useTranslation } from "@/components/LocaleProvider";
import { useStudyPickupBooking } from "@/hooks/useStudyPickupBooking";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { reservationFireAtMs } from "@/lib/studyPickup";
import { loadStudySplitState } from "@/lib/studySplit/storage";
import type { StudySplitRow } from "@/lib/studySplit/types";
import { useAppStore } from "@/store/useAppStore";

function ChevronIcon() {
  return (
    <svg
      className="pickup-card__chevron"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden
    >
      <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * ホーム：予約カード
 */
export function StudyPickupGauge() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const booking = useStudyPickupBooking();
  const profileSubjects = useAppStore((s) => s.profile.subjects);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const isStudying = useAppStore((s) => s.isStudying);

  const splitUserId = user?.uid ?? "guest";
  const [customOpen, setCustomOpen] = useState(false);
  const [customRows, setCustomRows] = useState<StudySplitRow[]>([]);
  const [customFilled, setCustomFilled] = useState(false);

  const subjectOptions = useMemo(
    () =>
      profileSubjects
        .filter((s) => s.name.trim())
        .map((s) => ({ id: s.id, name: s.name })),
    [profileSubjects]
  );

  const refreshCustomPlan = () => {
    const saved = loadStudySplitState(splitUserId);
    const filled = Boolean(saved?.rows?.length);
    setCustomRows(saved?.rows ?? []);
    setCustomFilled(filled);
    booking.setHasCustom(filled);
  };

  useEffect(() => {
    const saved = loadStudySplitState(splitUserId);
    const filled = Boolean(saved?.rows?.length);
    setCustomRows(saved?.rows ?? []);
    setCustomFilled(filled);
    booking.setHasCustom(filled);
  }, [splitUserId, booking.setHasCustom]);

  const activeSessionStartedAt =
    isStudying && studyingStartedAt != null ? studyingStartedAt : null;

  return (
    <>
      <section
        className={`pickup-card${booking.isBooked ? " pickup-card--booked" : ""}`}
        aria-label={t("studyPickup.cardAria")}
      >
        <div className="pickup-card__head">
          <div className="pickup-card__title-row">
            <span className="pickup-card__title-icon" aria-hidden>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <rect
                  x="3.5"
                  y="5"
                  width="17"
                  height="15.5"
                  rx="3"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
                <path
                  d="M8 3.5v3M16 3.5v3M3.5 9.5h17"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <path
                  d="M9.2 14.2l1.8 1.8 3.8-3.8"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <h2 className="pickup-card__title">{t("studyPickup.chip")}</h2>
            {!(booking.isBooked && booking.remainingLabel) ? (
              <p className="pickup-card__motto">{t("studyPickup.cardMotto")}</p>
            ) : null}
          </div>

          {booking.isBooked && booking.remainingLabel ? (
            <div className="pickup-card__countdown" aria-live="polite">
              <span className="pickup-card__countdown-icon" aria-hidden>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <circle
                    cx="12"
                    cy="12"
                    r="8"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                  <path
                    d="M12 8v4.2l2.6 1.6"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className="pickup-card__countdown-text">
                {booking.remainingLabel}
              </span>
            </div>
          ) : null}
        </div>

        <div
          className="pickup-card__tabs"
          role="group"
          aria-label={t("studyPickup.dayGroupAria")}
        >
          {(["today", "tomorrow"] as const).map((day) => {
            const active = booking.dayChoice === day;
            const invalid =
              booking.showIncomplete &&
              booking.incomplete.includes("day") &&
              !booking.hasDay;
            return (
              <button
                key={day}
                type="button"
                onClick={() => booking.selectDay(day)}
                aria-pressed={active}
                className={`pickup-card__tab v4-btn-tap${
                  active ? " pickup-card__tab--active" : ""
                }${
                  active && day === "tomorrow"
                    ? " pickup-card__tab--tomorrow-glow"
                    : ""
                }${invalid ? " pickup-card__field--invalid" : ""}`}
              >
                {t(
                  day === "today"
                    ? "studyPickup.dayToday"
                    : "studyPickup.dayTomorrow"
                )}
              </button>
            );
          })}
          <button
            type="button"
            className={`pickup-card__tab v4-btn-tap${
              customFilled ? " pickup-card__tab--filled" : ""
            }${
              booking.showIncomplete &&
              booking.incomplete.includes("custom") &&
              !booking.hasCustom
                ? " pickup-card__field--invalid"
                : ""
            }`}
            aria-label={t("studyPickup.openCustomAria")}
            aria-pressed={customFilled}
            onClick={() => {
              emitTapFeedback("study");
              booking.setShowIncomplete(false);
              refreshCustomPlan();
              setCustomOpen(true);
            }}
          >
            {t("studyPickup.customButton")}
          </button>
        </div>

        <div className="pickup-card__rows">
          <button
            type="button"
            tabIndex={0}
            className={`pickup-card__row v4-btn-tap${
              booking.hasTime ? " pickup-card__row--complete" : ""
            }${
              booking.showIncomplete && booking.incomplete.includes("time")
                ? " pickup-card__field--invalid"
                : ""
            }`}
            onClick={() => {
              booking.openScheduleSheet();
              booking.setShowIncomplete(false);
            }}
            aria-label={t("studyPickup.openScheduleAria")}
          >
            <span className="pickup-card__row-icon" aria-hidden>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <circle
                  cx="12"
                  cy="12"
                  r="8.25"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
                <path
                  d="M12 8v4.4l2.8 1.7"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="pickup-card__row-main">
              <span className="pickup-card__row-label">
                {t("studyPickup.timeShortLabel")}
              </span>
              <span className="pickup-card__row-value">{booking.clockLabel}</span>
            </span>
            <ChevronIcon />
          </button>
          {booking.memoryTimeApplied && booking.memoryClockLabel ? (
            <p className="pickup-card__memory-hint">
              {t("studyPickup.memoryTimeHint", {
                time: booking.memoryClockLabel,
              })}
            </p>
          ) : null}

          <button
            type="button"
            className={`pickup-card__row v4-btn-tap${
              booking.hasTasks ? " pickup-card__row--complete" : ""
            }${
              booking.showIncomplete && booking.incomplete.includes("tasks")
                ? " pickup-card__field--invalid"
                : ""
            }`}
            onClick={booking.openContentSheet}
            aria-label={t("studyPickup.openContentAria")}
          >
            <span className="pickup-card__row-icon" aria-hidden>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4.5 6.5c2.2-1.2 4.4-1.2 6.5 0v11c-2.1-1.1-4.3-1.1-6.5 0v-11zM19.5 6.5c-2.2-1.2-4.4-1.2-6.5 0v11c2.1-1.1 4.3-1.1 6.5 0v-11z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="pickup-card__row-main">
              <span className="pickup-card__row-text">
                {t("studyPickup.setupButton")}
              </span>
            </span>
            <ChevronIcon />
          </button>
        </div>

        {booking.isBooked ? (
          <button
            type="button"
            className="pickup-card__start pickup-card__start--booked"
            disabled
          >
            <span className="pickup-card__start-label">
              {t("studyPickup.bookedButton")}
            </span>
          </button>
        ) : (
          <button
            type="button"
            className={`pickup-card__start v4-btn-gradient-reward v4-btn-tap v4-btn-tap--reward${
              !booking.canBook || booking.isDraftPast
                ? " pickup-card__start--incomplete"
                : ""
            }`}
            onClick={() => booking.bookReservation()}
          >
            <span className="pickup-card__start-play" aria-hidden>
              ▶
            </span>
            <span className="pickup-card__start-label">
              {t("studyPickup.startButton")}
            </span>
            <span className="pickup-card__start-arrow" aria-hidden>
              →
            </span>
          </button>
        )}

        {booking.showMinBreakHint ? (
          <p className="mt-2 text-center text-[0.7rem] font-medium leading-snug text-muted/70">
            {t("break.minDurationHint")}
          </p>
        ) : null}

        <p className="pickup-card__note">
          {booking.showIncomplete && booking.isDraftPast
            ? t("studyPickup.pastTimeError")
            : booking.showIncomplete && booking.incomplete.includes("custom")
              ? t("studyPickup.customRequired")
              : t("studyPickup.notifyHint")}
        </p>

        {booking.isBooked ? (
          <button
            type="button"
            className="pickup-card__cancel v4-btn-tap"
            onClick={booking.cancelBooking}
          >
            {t("studyPickup.cancelBooking")}
          </button>
        ) : null}
      </section>

      <StudyPickupScheduleSheet
        open={booking.scheduleOpen}
        onClose={() => booking.setScheduleOpen(false)}
        reservation={booking.draftForSheet}
        dayChoice={booking.dayChoice ?? "today"}
        onCommit={booking.commitSchedule}
      />
      <StudyPickupContentSheet
        open={booking.contentOpen}
        onClose={() => {
          booking.setContentOpen(false);
          booking.setShowIncomplete(false);
        }}
      />
      <StudySplitCustomizeModal
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        userId={splitUserId}
        sessionStartedAt={activeSessionStartedAt}
        startClockAtMs={
          booking.draftForSheet && (booking.isBooked || booking.hasTime)
            ? reservationFireAtMs(booking.draftForSheet)
            : null
        }
        initialRows={customRows}
        subjects={subjectOptions}
        requireNonEmptySave
        onSaved={(rows) => {
          const filled = rows.length > 0;
          setCustomRows(rows);
          setCustomFilled(filled);
          booking.setHasCustom(filled);
          if (filled) booking.setShowIncomplete(false);
        }}
      />
    </>
  );
}
