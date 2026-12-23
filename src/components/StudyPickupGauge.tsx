"use client";

import { useEffect, useState } from "react";
import { StudyPickupContentSheet } from "@/components/StudyPickupContentSheet";
import { StudyPickupScheduleSheet } from "@/components/StudyPickupScheduleSheet";
import { useAuth } from "@/components/AuthProvider";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useStudyPickupBooking } from "@/hooks/useStudyPickupBooking";
import { SETUP_PUSH_PATH } from "@/lib/onboardingGate";
import {
  hasExistingPushSubscription,
  isWebPushSupported,
} from "@/lib/push/client";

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
 * ホーム：予約カード（日・終了時刻・勉強内容 → お迎え）
 */
export function StudyPickupGauge() {
  const { t } = useTranslation();
  const router = useAppRouter();
  const { user, isGuest } = useAuth();
  const booking = useStudyPickupBooking();
  const [canPromiseNotify, setCanPromiseNotify] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (isGuest || !user) {
        if (!cancelled) setCanPromiseNotify(false);
        return;
      }
      if (
        typeof Notification === "undefined" ||
        Notification.permission !== "granted" ||
        !isWebPushSupported()
      ) {
        if (!cancelled) setCanPromiseNotify(false);
        return;
      }
      const subscribed = await hasExistingPushSubscription();
      if (!cancelled) setCanPromiseNotify(subscribed);
    };
    void check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isGuest, user]);

  const incompleteLines: string[] = [];
  if (booking.showIncomplete) {
    if (booking.incomplete.includes("day")) {
      incompleteLines.push(t("studyPickup.dayRequired"));
    }
    if (booking.incomplete.includes("time")) {
      incompleteLines.push(t("studyPickup.timeRequired"));
    }
    if (booking.incomplete.includes("content")) {
      incompleteLines.push(t("studyPickup.contentRequired"));
    }
    if (booking.incomplete.includes("subject")) {
      incompleteLines.push(t("studyPickup.subjectRequired"));
    }
    if (booking.isDraftPast && booking.hasTime && booking.hasDay) {
      incompleteLines.push(t("studyPickup.pastTimeError"));
    }
  }

  let note = t("studyPickup.notifyUnavailable");
  if (booking.showMinBreakHint) {
    note = t("break.minDurationHint");
  } else if (incompleteLines.length > 0) {
    note = incompleteLines.join("\n");
  } else if (canPromiseNotify) {
    note = t("studyPickup.notifyHint");
  } else if (isGuest || !user) {
    note = t("studyPickup.notifyGuest");
  } else {
    note = t("studyPickup.notifyUnavailable");
  }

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

          <button
            type="button"
            className={`pickup-card__row v4-btn-tap${
              booking.hasTasks ? " pickup-card__row--complete" : ""
            }${
              booking.showIncomplete &&
              (booking.incomplete.includes("content") ||
                booking.incomplete.includes("subject"))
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
                {booking.contentSummary || t("studyPickup.setupButton")}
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
            <span className="pickup-card__start-label">
              {t("studyPickup.bookButton")}
            </span>
          </button>
        )}

        {booking.showMinBreakHint ? (
          <p className="mt-2 text-center text-[0.7rem] font-medium leading-snug text-muted/70">
            {t("break.minDurationHint")}
          </p>
        ) : null}

        <p className="pickup-card__note whitespace-pre-line">{note}</p>

        {!canPromiseNotify && !isGuest && user ? (
          <button
            type="button"
            className="mt-2 w-full text-center text-xs text-muted underline-offset-2 hover:underline"
            onClick={() => router.push(SETUP_PUSH_PATH)}
          >
            {t("studyPickup.notifySetupCta")}
          </button>
        ) : null}

        {!canPromiseNotify && (isGuest || !user) ? (
          <button
            type="button"
            className="mt-2 w-full text-center text-xs text-muted underline-offset-2 hover:underline"
            onClick={() => router.push("/login")}
          >
            {t("studyPickup.notifyLoginCta")}
          </button>
        ) : null}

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
        isBooked={booking.isBooked}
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
    </>
  );
}
