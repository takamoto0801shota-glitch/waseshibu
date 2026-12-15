import {
  emptyAfterTaskRows,
  normalizeAfterTaskRows,
  type AfterTaskRow,
} from "@/lib/breakAfterTasks";

/** 先行お迎えの1回限り予約（端末の壁時計＝ローカル日付・時刻） */
export interface StudyPickupReservation {
  targetDate: string;
  hour: number;
  minute: number;
  /** タイマーモードで設定した勉強分数 */
  studyMinutes?: number | null;
  /**
   * 予約確定時の lead（fireAt − now）。短ラダー判定用。
   * リロード後も残り時間で再判定しないために永続化する。
   */
  ladderLeadAtScheduleMs?: number | null;
}

/** 端末ローカルの今日 (YYYY-MM-DD) */
export function todayStrLocal(): string {
  return formatLocalDate(new Date());
}

export function tomorrowStrLocal(): string {
  return addDaysToDateStr(todayStrLocal(), 1);
}

/** @deprecated 互換 alias — お迎えはローカル日付を使う */
export function tomorrowStrJST(): string {
  return tomorrowStrLocal();
}

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y!, m! - 1, d! + days);
  return formatLocalDate(date);
}

/**
 * 予約の「日付 + 時分」を端末ローカルの壁時計として解釈する。
 * （ユーザーが選んだ 19:00 ＝ その端末の 19:00。JST 固定だと UTC+8 環境で1時間ズレる）
 */
export function reservationDateTimeToMs(
  date: string,
  hour: number,
  minute: number
): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!, hour, minute, 0, 0).getTime();
}

/** @deprecated 互換 alias */
export function jstDateTimeToMs(
  date: string,
  hour: number,
  minute: number
): number {
  return reservationDateTimeToMs(date, hour, minute);
}

export function reservationFireAtMs(
  reservation: StudyPickupReservation
): number {
  return reservationDateTimeToMs(
    reservation.targetDate,
    reservation.hour,
    reservation.minute
  );
}

export function isReservationPast(
  reservation: StudyPickupReservation,
  now = Date.now()
): boolean {
  return reservationFireAtMs(reservation) <= now;
}

/** 開始時刻がまだ来ていない予約がある（完了待ち印が付いていても、未来なら Push を守る） */
export function hasFutureStudyPickupBooking(
  reservation: StudyPickupReservation | null | undefined,
  _awaitingContinue = false,
  now = Date.now()
): boolean {
  if (!reservation) return false;
  return !isReservationPast(reservation, now);
}

/** 予約到来後〜勉強開始前（延長タイマー中も含む） */
export function isStudyPickupAwaitingFlow(state: {
  studyPickup: StudyPickupReservation | null | undefined;
  studyPickupAwaitingContinue?: boolean;
}): boolean {
  if (!state.studyPickup) return false;
  return (
    !!state.studyPickupAwaitingContinue ||
    isReservationPast(state.studyPickup)
  );
}

export function normalizeStudyPickupReservation(
  raw: unknown
): StudyPickupReservation | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<StudyPickupReservation>;
  if (
    typeof item.targetDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.targetDate)
  ) {
    return null;
  }
  const hour =
    typeof item.hour === "number" ? item.hour : Number(item.hour);
  const minute =
    typeof item.minute === "number" ? item.minute : Number(item.minute);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  if (!Number.isFinite(minute) || minute < 0 || minute > 59) return null;
  const rawStudy =
    typeof item.studyMinutes === "number"
      ? item.studyMinutes
      : item.studyMinutes != null
        ? Number(item.studyMinutes)
        : null;
  const studyMinutes =
    rawStudy != null && Number.isFinite(rawStudy) && rawStudy > 0
      ? Math.min(600, Math.max(1, Math.round(rawStudy)))
      : null;
  const rawLead =
    typeof item.ladderLeadAtScheduleMs === "number"
      ? item.ladderLeadAtScheduleMs
      : item.ladderLeadAtScheduleMs != null
        ? Number(item.ladderLeadAtScheduleMs)
        : null;
  const ladderLeadAtScheduleMs =
    rawLead != null && Number.isFinite(rawLead) && rawLead >= 0
      ? Math.round(rawLead)
      : null;
  return {
    targetDate: item.targetDate,
    hour: Math.floor(hour),
    minute: Math.floor(minute),
    studyMinutes,
    ...(ladderLeadAtScheduleMs != null ? { ladderLeadAtScheduleMs } : {}),
  };
}

export function normalizeStudyPickupTasks(raw: unknown): AfterTaskRow[] {
  return normalizeAfterTaskRows(raw);
}

export function formatPickupClock(reservation: StudyPickupReservation): string {
  const hh = String(reservation.hour).padStart(2, "0");
  const mm = String(reservation.minute).padStart(2, "0");
  return `${hh}:${mm}`;
}

/** 24時間ウィンドウで「お迎えまで」の進捗（0→1） */
export function pickupProgressRatio(
  reservation: StudyPickupReservation,
  now = Date.now()
): number {
  const fireAt = reservationFireAtMs(reservation);
  if (fireAt <= now) return 1;
  const remaining = fireAt - now;
  const windowMs = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.min(1, 1 - remaining / windowMs));
}

export function formatPickupRemainingMs(ms: number): {
  hours: number;
  minutes: number;
} {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60_000));
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}

export function parsePickupTimeFields(
  hourText: string,
  minuteText: string,
  fallbackHour = 19,
  fallbackMinute = 0
): { hour: number; minute: number } {
  const parsedHour = Number.parseInt(hourText.trim(), 10);
  const parsedMinute = Number.parseInt(minuteText.trim(), 10);
  const hour = Number.isFinite(parsedHour)
    ? Math.min(23, Math.max(0, parsedHour))
    : fallbackHour;
  const minute = Number.isFinite(parsedMinute)
    ? Math.min(59, Math.max(0, parsedMinute))
    : fallbackMinute;
  return { hour, minute };
}

export function emptyStudyPickupTasks(): AfterTaskRow[] {
  return emptyAfterTaskRows();
}
