import { todayStrJST } from "@/lib/dateUtils";
import type { DailyRecord } from "@/lib/types";

function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function hasStudiedToday(records: DailyRecord[]): boolean {
  const today = todayStrJST();
  return records.some(
    (r) =>
      r.date === today && (r.studyMinutes > 0 || r.unlockedMinutes > 0)
  );
}

function activeStudyDates(records: DailyRecord[]): string[] {
  return Array.from(
    new Set(
      records
        .filter((r) => r.studyMinutes > 0 || r.unlockedMinutes > 0)
        .map((r) => r.date)
    )
  ).sort();
}

/** 最後に勉強した日からの経過日数。記録がなければ null */
export function daysSinceLastStudy(records: DailyRecord[]): number | null {
  const dates = activeStudyDates(records);
  if (dates.length === 0) return null;
  const last = dates[dates.length - 1]!;
  const today = parseDate(todayStrJST());
  const lastDate = parseDate(last);
  const diffMs = today.getTime() - lastDate.getTime();
  return Math.max(0, Math.floor(diffMs / 86_400_000));
}

export type RetentionTone =
  | "empty"
  | "done_today"
  | "streak_open"
  | "returning";

/** Slice 2: ホーム継続コピー用のトーン（責めない復帰優先） */
export function resolveRetentionTone(records: DailyRecord[]): RetentionTone {
  const dates = activeStudyDates(records);
  if (dates.length === 0) return "empty";
  if (hasStudiedToday(records)) return "done_today";
  const gap = daysSinceLastStudy(records);
  if (gap != null && gap >= 2) return "returning";
  return "streak_open";
}

/** 直近7日（今日含む）の勉強日数 */
export function countStudyDaysInLastWeek(records: DailyRecord[]): number {
  const today = parseDate(todayStrJST());
  const active = new Set(activeStudyDates(records));
  let count = 0;
  for (let i = 0; i < 7; i++) {
    if (active.has(formatDate(addDays(today, -i)))) count += 1;
  }
  return count;
}
