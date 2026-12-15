"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { hasCompleteAfterTaskRow } from "@/lib/breakAfterTasks";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { isIntentionalHomeNavigationAllowed } from "@/lib/homeNavigation";
import {
  cancelStudyPickupNotification,
  reconcileStudyPickupPushFromStore,
} from "@/lib/notifications/notificationService";
import {
  formatPickupRemainingMs,
  isReservationPast,
  reservationFireAtMs,
  todayStrLocal,
  tomorrowStrLocal,
  type StudyPickupReservation,
} from "@/lib/studyPickup";
import { MIN_BREAK_MINUTES } from "@/lib/todayDurationInput";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppStore } from "@/store/useAppStore";

const MIN_BREAK_MS = MIN_BREAK_MINUTES * 60_000;

export type PickupDayChoice = "today" | "tomorrow";
export type IncompleteField = "day" | "time" | "tasks";

const DEFAULT_HOUR = 19;
const DEFAULT_MINUTE = 0;

function dateForDay(day: PickupDayChoice): string {
  return day === "tomorrow" ? tomorrowStrLocal() : todayStrLocal();
}

function dayFromReservation(
  reservation: StudyPickupReservation
): PickupDayChoice {
  return reservation.targetDate === tomorrowStrLocal() ? "tomorrow" : "today";
}

/**
 * ホーム予約カード／勉強後の次予約画面で共有する予約ロジック。
 */
export function useStudyPickupBooking() {
  const router = useAppRouter();
  const pathname = usePathname();
  const { t } = useTranslation();
  const reservation = useAppStore((s) => s.studyPickup);
  const studyPickupTasks = useAppStore((s) => s.studyPickupTasks);
  const studyPickupAwaitingContinue = useAppStore(
    (s) => s.studyPickupAwaitingContinue
  );
  const setStudyPickupReservation = useAppStore(
    (s) => s.setStudyPickupReservation
  );
  const setStudyPickupAwaitingContinue = useAppStore(
    (s) => s.setStudyPickupAwaitingContinue
  );

  const [dayChoice, setDayChoice] = useState<PickupDayChoice | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [minute, setMinute] = useState<number | null>(null);
  const [dayTouched, setDayTouched] = useState(false);
  const [timeTouched, setTimeTouched] = useState(false);

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [contentOpen, setContentOpen] = useState(false);
  const [showIncomplete, setShowIncomplete] = useState(false);
  const [showMinBreakHint, setShowMinBreakHint] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const onBookNextPage = pathname?.startsWith("/book-next") ?? false;

  const isBooked = Boolean(
    reservation &&
      !isReservationPast(reservation, now) &&
      !studyPickupAwaitingContinue
  );

  useEffect(() => {
    if (!reservation || isReservationPast(reservation)) return;
    setDayChoice(dayFromReservation(reservation));
    setHour(reservation.hour);
    setMinute(reservation.minute);
    setDayTouched(true);
    setTimeTouched(true);
  }, [reservation]);

  // Slice 1: 終了後の軽い再予約は「明日」を初期選択（予約ロジック・Push 経路は変更しない）
  useEffect(() => {
    if (!onBookNextPage) return;
    if (reservation && !isReservationPast(reservation)) return;
    if (dayChoice != null) return;
    setDayChoice("tomorrow");
  }, [onBookNextPage, reservation, dayChoice]);

  useEffect(() => {
    if (!isBooked) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isBooked]);

  // 予約時刻到来 → お迎え完了へ（次予約画面では引き戻さない）
  useEffect(() => {
    if (!reservation) return;
    if (onBookNextPage) return;
    if (studyPickupAwaitingContinue || isReservationPast(reservation, now)) {
      if (isIntentionalHomeNavigationAllowed()) return;
      if (!studyPickupAwaitingContinue) {
        setStudyPickupAwaitingContinue(true);
      }
      router.replace("/pickup-complete");
    }
  }, [
    reservation,
    now,
    onBookNextPage,
    studyPickupAwaitingContinue,
    setStudyPickupAwaitingContinue,
    router,
  ]);

  // 次予約画面: 期限切れ／完了待ちの名残を掃除して新規入力できるようにする
  useEffect(() => {
    if (!onBookNextPage) return;
    if (!reservation && !studyPickupAwaitingContinue) return;
    if (reservation && isReservationPast(reservation)) {
      void cancelStudyPickupNotification({
        force: true,
        reason: "book-next-past-cleanup",
      });
      setStudyPickupReservation(null);
      return;
    }
    if (studyPickupAwaitingContinue) {
      setStudyPickupAwaitingContinue(false);
    }
  }, [
    onBookNextPage,
    reservation,
    studyPickupAwaitingContinue,
    setStudyPickupReservation,
    setStudyPickupAwaitingContinue,
  ]);

  const hasDay = dayTouched && dayChoice != null;
  const hasTime = timeTouched && hour != null && minute != null;
  const hasTasks = hasCompleteAfterTaskRow(studyPickupTasks);

  const incomplete = useMemo(() => {
    const fields: IncompleteField[] = [];
    if (!hasDay) fields.push("day");
    if (!hasTime) fields.push("time");
    if (!hasTasks) fields.push("tasks");
    return fields;
  }, [hasDay, hasTime, hasTasks]);

  const canBook = incomplete.length === 0;

  const isDraftPast = useMemo(() => {
    if (dayChoice == null || hour == null || minute == null) return false;
    return (
      reservationFireAtMs({
        targetDate: dateForDay(dayChoice),
        hour,
        minute,
      }) <= now
    );
  }, [dayChoice, hour, minute, now]);

  useEffect(() => {
    if (dayChoice !== "today" || hour == null || minute == null) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [dayChoice, hour, minute]);

  const clockLabel =
    hour != null && minute != null
      ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
      : `${String(DEFAULT_HOUR).padStart(2, "0")}:${String(DEFAULT_MINUTE).padStart(2, "0")}`;

  const remainingLabel = useMemo(() => {
    if (!reservation || !isBooked) return null;
    const ms = Math.max(0, reservationFireAtMs(reservation) - now);
    const { hours, minutes } = formatPickupRemainingMs(ms);
    if (hours > 0) {
      return t("studyPickup.remainingHoursMinutes", { h: hours, m: minutes });
    }
    return t("studyPickup.remainingMinutes", { m: minutes });
  }, [reservation, isBooked, now, t]);

  const patchBookedReservation = (
    patch: Partial<StudyPickupReservation>
  ) => {
    if (!reservation || !isBooked) return;
    setStudyPickupReservation({ ...reservation, ...patch });
  };

  const selectDay = (day: PickupDayChoice) => {
    emitTapFeedback(day === "tomorrow" ? "reward" : "study");
    setDayChoice(day);
    setDayTouched(true);
    setShowIncomplete(false);
    setShowMinBreakHint(false);
    if (isBooked && reservation) {
      const targetDate = dateForDay(day);
      const nextFireAt = reservationFireAtMs({
        ...reservation,
        targetDate,
      });
      patchBookedReservation({
        targetDate,
        ladderLeadAtScheduleMs: Math.max(0, nextFireAt - Date.now()),
      });
    }
  };

  const openScheduleSheet = () => {
    emitTapFeedback("study");
    setScheduleOpen(true);
  };

  const openContentSheet = () => {
    emitTapFeedback("study");
    setContentOpen(true);
    setShowIncomplete(false);
  };

  const bookReservation = () => {
    if (!canBook || dayChoice == null || hour == null || minute == null) {
      emitTapFeedback("light");
      setShowIncomplete(true);
      setShowMinBreakHint(false);
      return false;
    }
    const draft = {
      targetDate: dateForDay(dayChoice),
      hour,
      minute,
    };
    if (isReservationPast(draft)) {
      emitTapFeedback("light");
      setShowIncomplete(true);
      setShowMinBreakHint(false);
      setNow(Date.now());
      return false;
    }
    const fireAt = reservationFireAtMs(draft);
    // 開始までが 4分半未満だとラダー用の休憩が取れない
    if (fireAt - Date.now() < MIN_BREAK_MS) {
      emitTapFeedback("light");
      setShowMinBreakHint(true);
      setShowIncomplete(false);
      return false;
    }
    emitTapFeedback("reward");
    setShowIncomplete(false);
    setShowMinBreakHint(false);
    // 短ラダー判定用 lead を予約時に固定（リロード後の残り再判定を防ぐ）
    setStudyPickupReservation({
      ...draft,
      ladderLeadAtScheduleMs: Math.max(0, fireAt - Date.now()),
    });
    // book-next の handleBook が reconcile→home を直列で行う。
    // ここで並行 reconcile すると stale fence cancel レースの元になるので起動しない。
    // （book-next 以外の呼び出し元向けに、ホームへ行かない場合だけ裏で確保）
    if (!onBookNextPage) {
      void reconcileStudyPickupPushFromStore("book-reservation").then((ok) => {
        if (ok) return;
        window.setTimeout(() => {
          void reconcileStudyPickupPushFromStore("book-reservation-retry");
        }, 2_500);
      });
    }
    return true;
  };

  const cancelBooking = () => {
    if (!isBooked) return;
    emitTapFeedback("light");
    void cancelStudyPickupNotification({
      force: true,
      reason: "user-cancel-booking",
    });
    setStudyPickupReservation(null);
  };

  const draftForSheet: StudyPickupReservation | null =
    dayChoice != null && hour != null && minute != null
      ? {
          targetDate: dateForDay(dayChoice),
          hour,
          minute,
        }
      : null;

  const commitSchedule = (next: StudyPickupReservation) => {
    setHour(next.hour);
    setMinute(next.minute);
    setTimeTouched(true);
    setDayChoice(
      next.targetDate === tomorrowStrLocal() ? "tomorrow" : "today"
    );
    setDayTouched(true);
    setShowIncomplete(false);
    setShowMinBreakHint(false);
    if (isBooked) {
      const nextFireAt = reservationFireAtMs(next);
      patchBookedReservation({
        hour: next.hour,
        minute: next.minute,
        targetDate: next.targetDate,
        ladderLeadAtScheduleMs: Math.max(0, nextFireAt - Date.now()),
      });
    }
  };

  return {
    dayChoice,
    hour,
    minute,
    scheduleOpen,
    setScheduleOpen,
    contentOpen,
    setContentOpen,
    showIncomplete,
    setShowIncomplete,
    showMinBreakHint,
    isBooked,
    hasDay,
    hasTime,
    hasTasks,
    incomplete,
    canBook,
    isDraftPast,
    clockLabel,
    remainingLabel,
    draftForSheet,
    selectDay,
    openScheduleSheet,
    openContentSheet,
    bookReservation,
    cancelBooking,
    commitSchedule,
  };
}
