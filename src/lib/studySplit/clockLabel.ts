import type { Locale } from "@/lib/i18n/types";

/** 予定表バーの開始時刻表記。ja は 22:15、en は 10:15 PM（端末のローカル時刻）。 */
export function formatStudySplitClock(ms: number, locale: Locale): string {
  const date = new Date(ms);
  if (locale === "ja") {
    const h = String(date.getHours()).padStart(2, "0");
    const m = String(date.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/** `<input type="time">` 用の HH:mm（ローカル）。 */
export function formatStudySplitTimeInput(ms: number): string {
  const date = new Date(ms);
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/**
 * HH:mm を dayAnchorMs と同じ暦日に載せた ms にする。
 * 不正な文字列は null。
 */
export function parseStudySplitTimeInput(
  value: string,
  dayAnchorMs: number
): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  const next = new Date(dayAnchorMs);
  next.setHours(hours, minutes, 0, 0);
  return next.getTime();
}
