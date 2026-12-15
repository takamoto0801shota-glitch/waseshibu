"use client";

import { SessionFlowChip } from "@/components/SessionFlowChip";
import { StudyPickupContentSheet } from "@/components/StudyPickupContentSheet";
import { StudyPickupScheduleSheet } from "@/components/StudyPickupScheduleSheet";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useStudyPickupBooking } from "@/hooks/useStudyPickupBooking";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { allowIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { shouldPersistAppData } from "@/lib/guestMode";
import { getCachedAuthUid, HOME_PATH } from "@/lib/onboardingGate";
import { persistSessionSnapshot } from "@/lib/sessionRestore";

function ChevronIcon() {
  return (
    <svg
      className="book-next-row__chevron"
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

function ClockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 8v4.4l2.8 1.7"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4.5 6.5c2.2-1.2 4.4-1.2 6.5 0v11c-2.1-1.1-4.3-1.1-6.5 0v-11zM19.5 6.5c-2.2-1.2-4.4-1.2-6.5 0v11c2.1-1.1 4.3-1.1 6.5 0v-11z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 勉強終了後：次の勉強を今のうちに予約（モック準拠・ホームと同じ予約ロジック）
 */
export function BookNextStudySetup() {
  const { t } = useTranslation();
  const router = useAppRouter();
  const booking = useStudyPickupBooking();

  const goHome = () => {
    emitTapFeedback("light");
    allowIntentionalHomeNavigation();
    router.replace(HOME_PATH);
  };

  const handleBook = () => {
    const ok = booking.bookReservation();
    if (!ok) return;
    const uid = getCachedAuthUid();
    if (uid && shouldPersistAppData()) {
      persistSessionSnapshot(uid);
    }
    // 予約ラダー必須段が揃ってからホームへ（先取り失敗のまま帰るのを防ぐ）
    void (async () => {
      try {
        const {
          isStudyPickupLadderSynced,
          reconcileStudyPickupPushFromStore,
          retryNotificationSchedule,
        } = await import("@/lib/notifications/notificationService");
        const { reservationFireAtMs } = await import("@/lib/studyPickup");
        const { useAppStore } = await import("@/store/useAppStore");
        const pickup = useAppStore.getState().studyPickup;
        if (pickup) {
          const fireAt = reservationFireAtMs(pickup);
          await retryNotificationSchedule(
            async () => {
              const ok = await reconcileStudyPickupPushFromStore(
                "book-next-before-home"
              );
              return ok && isStudyPickupLadderSynced(fireAt);
            },
            () => useAppStore.getState().studyPickup == null,
            [0, 400, 1_000, 2_000, 4_000]
          );
        }
      } catch (error) {
        console.warn("[push] book-next: reconcile before home failed", error);
      }
      allowIntentionalHomeNavigation();
      router.replace(HOME_PATH);
    })();
  };

  const fieldInvalid = (field: "day" | "time" | "tasks") =>
    booking.showIncomplete && booking.incomplete.includes(field);

  return (
    <div className="app-screen-shell cosmos-navy-bg book-next-page">
      <SessionFlowChip>{t("bookNext.chip")}</SessionFlowChip>

      <main className="flex-1 flex flex-col max-w-md mx-auto w-full px-5 min-h-0 overflow-y-auto">
        <header className="book-next-hero shrink-0">
          <p className="book-next-hero__brand">ASTROFOCUS</p>
          <h1 className="book-next-hero__title">
            {t("bookNext.title")}
            <span className="v4-title-gradient">{t("bookNext.titleAccent")}</span>
            {t("bookNext.titleSuffix")}
          </h1>
          <p className="book-next-hero__sub">{t("bookNext.subtitle")}</p>
        </header>

        {booking.isBooked && booking.remainingLabel ? (
          <div className="book-next-booked shrink-0" aria-live="polite">
            <p className="book-next-booked__eyebrow">{t("bookNext.bookedEyebrow")}</p>
            <p className="book-next-booked__remain">{booking.remainingLabel}</p>
          </div>
        ) : null}

        <div className="mt-6 flex flex-col shrink-0">
          <div
            className="book-next-days"
            role="group"
            aria-label={t("studyPickup.dayGroupAria")}
          >
            {(["today", "tomorrow"] as const).map((day) => {
              const active = booking.dayChoice === day;
              const invalid = fieldInvalid("day") && !booking.hasDay;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => booking.selectDay(day)}
                  aria-pressed={active}
                  className={`book-next-day v4-btn-tap${
                    active ? " book-next-day--active" : ""
                  }${invalid ? " book-next-field--invalid" : ""}`}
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

          <section className="book-next-block">
            <p className="book-next-block__label">{t("bookNext.timeLabel")}</p>
            <button
              type="button"
              onClick={() => {
                booking.openScheduleSheet();
                booking.setShowIncomplete(false);
              }}
              aria-label={t("studyPickup.openScheduleAria")}
              className={`book-next-row v4-btn-tap${
                booking.hasTime ? " book-next-row--set" : ""
              }${fieldInvalid("time") ? " book-next-field--invalid" : ""}`}
            >
              <span className="book-next-row__icon">
                <ClockIcon />
              </span>
              <span className="book-next-row__main">
                <span className="book-next-row__value">
                  {booking.hasTime
                    ? booking.clockLabel
                    : t("bookNext.timePlaceholder")}
                </span>
              </span>
              <ChevronIcon />
            </button>
            {booking.memoryTimeApplied && booking.memoryClockLabel ? (
              <p className="book-next-memory-hint">
                {t("bookNext.memoryTimeHint", {
                  time: booking.memoryClockLabel,
                })}
              </p>
            ) : null}
          </section>

          <section className="book-next-block">
            <p className="book-next-block__label">{t("bookNext.durationLabel")}</p>
            <button
              type="button"
              onClick={booking.openContentSheet}
              aria-label={t("studyPickup.openContentAria")}
              className={`book-next-row v4-btn-tap${
                booking.hasTasks ? " book-next-row--set" : ""
              }${fieldInvalid("tasks") ? " book-next-field--invalid" : ""}`}
            >
              <span className="book-next-row__icon">
                <BookIcon />
              </span>
              <span className="book-next-row__main">
                <span className="book-next-row__value">
                  {booking.hasTasks
                    ? t("studyPickup.setupButton")
                    : t("bookNext.durationPlaceholder")}
                </span>
              </span>
              <ChevronIcon />
            </button>
            {booking.memoryTasksApplied && booking.hasTasks ? (
              <p className="book-next-memory-hint">
                {t("bookNext.memoryTasksHint")}
              </p>
            ) : null}
            {booking.canSuggestTasks ? (
              <button
                type="button"
                className="book-next-memory-cta v4-btn-tap"
                onClick={() => booking.applyMemoryTasks()}
              >
                {t("bookNext.memoryTasksCta")}
              </button>
            ) : null}
          </section>

          <section className="book-next-block">
            <button
              type="button"
              className={`book-next-tasks-cta${
                booking.hasTasks ? " book-next-tasks-cta--set" : ""
              }`}
              aria-disabled="true"
            >
              <span className="book-next-tasks-cta__label">
                {t("bookNext.tasksCta")}
              </span>
            </button>
          </section>

          {booking.showIncomplete ? (
            <p className="book-next-error">
              {booking.isDraftPast
                ? t("studyPickup.pastTimeError")
                : t("bookNext.incompleteHint")}
            </p>
          ) : null}
        </div>
      </main>

      <div className="app-screen-footer flex flex-col gap-3">
        {booking.isBooked ? (
          <>
            <button
              type="button"
              onClick={goHome}
              className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base font-bold"
            >
              {t("bookNext.goHome")}
            </button>
            <button
              type="button"
              onClick={booking.cancelBooking}
              className="v4-btn-tap w-full py-3.5 text-sm text-muted"
            >
              {t("studyPickup.cancelBooking")}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleBook}
              className={`v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base font-bold${
                !booking.canBook || booking.isDraftPast ? " opacity-70" : ""
              }`}
            >
              {t("bookNext.bookCta")}
            </button>
            {booking.showMinBreakHint ? (
              <p className="text-center text-[0.7rem] font-medium leading-snug text-muted/70">
                {t("break.minDurationHint")}
              </p>
            ) : null}
            <button
              type="button"
              onClick={goHome}
              className="v4-btn-tap w-full py-3.5 text-sm text-muted"
            >
              {t("bookNext.skipHome")}
            </button>
          </>
        )}
      </div>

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
    </div>
  );
}
