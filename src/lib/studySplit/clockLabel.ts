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
