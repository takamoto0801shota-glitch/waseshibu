import { todayStrJST } from "@/lib/dateUtils";
import type { DailyRecord } from "@/lib/types";

export type WeekdayKey =
  | "mon"
  | "tue"
  | "wed"
  | "thu"
  | "fri"
  | "sat"
  | "sun";

export type WeekStreakDay = {
  date: string;
  weekdayKey: WeekdayKey;
  done: boolean;
  isToday: boolean;
  /** 週の最終日（ゴールの星） */
  isGoal: boolean;
};

function parseYmd(dateStr: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { y: y!, m: m!, d: d! };
}

/** YYYY-MM-DD を JST 正午として扱い、曜日を取る */
export function weekdayKeyJST(dateStr: string): WeekdayKey {
  const { y, m, d } = parseYmd(dateStr);
  const mm = String(m).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  const instant = new Date(`${y}-${mm}-${dd}T12:00:00+09:00`);
  const short = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    weekday: "short",
  }).format(instant);
  const map: Record<string, WeekdayKey> = {
    Mon: "mon",
    Tue: "tue",
    Wed: "wed",
    Thu: "thu",
    Fri: "fri",
    Sat: "sat",
    Sun: "sun",
  };
  return map[short] ?? "mon";
}

function formatYmd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function addDaysYmd(dateStr: string, days: number): string {
  const { y, m, d } = parseYmd(dateStr);
  const utc = Date.UTC(y, m - 1, d + days);
  const dt = new Date(utc);
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function toDateStrJST(isoOrDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return todayStrJST();
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
  }).format(d);
}

/** 初回利用日: setupLockedAt → 最古の記録 → 今日 */
export function resolveFirstUseDate(args: {
  setupLockedAt?: string | null;
  records: DailyRecord[];
  today?: string;
}): string {
  const today = args.today ?? todayStrJST();
  if (args.setupLockedAt) return toDateStrJST(args.setupLockedAt);
  const dates = args.records
    .map((r) => r.date)
    .filter(Boolean)
    .sort();
  if (dates.length > 0) return dates[0]!;
  return today;
}

function activeStudyDates(records: DailyRecord[]): Set<string> {
  return new Set(
    records
      .filter((r) => r.studyMinutes > 0 || r.unlockedMinutes > 0)
      .map((r) => r.date)
  );
}

/**
 * 初めて使った日の曜日を左端にした、いまの7日バー。
 * 例: 初回が水 → 水木金土日月火
 */
export function buildWeekStreakBar(args: {
  firstUseDate: string;
  records: DailyRecord[];
  today?: string;
  /** Day Complete 直後など、今日を完了扱いにする */
  forceTodayDone?: boolean;
}): WeekStreakDay[] {
  const today = args.today ?? todayStrJST();
  const first = args.firstUseDate <= today ? args.firstUseDate : today;
  const anchorKey = weekdayKeyJST(first);

  let weekStart = today;
  for (let back = 0; back < 7; back++) {
    const candidate = addDaysYmd(today, -back);
    if (weekdayKeyJST(candidate) === anchorKey) {
      weekStart = candidate;
      break;
    }
  }
  if (weekStart < first) {
    weekStart = first;
  }

  const active = activeStudyDates(args.records);

  return Array.from({ length: 7 }, (_, i) => {
    const date = addDaysYmd(weekStart, i);
    const isToday = date === today;
    const done =
      active.has(date) || (Boolean(args.forceTodayDone) && isToday);
    return {
      date,
      // 必ずその日の実曜日（ラベルずれ防止）
      weekdayKey: weekdayKeyJST(date),
      done,
      isToday,
      isGoal: i === 6,
    };
  });
}

/** 今日以降でまだ空いている日数（一周までの残り） */
export function countRemainingWeekDays(days: WeekStreakDay[]): number {
  const today = days.find((d) => d.isToday)?.date;
  if (!today) return days.filter((d) => !d.done).length;
  return days.filter((d) => d.date >= today && !d.done).length;
}

/** 隣接する完了日をグループ化（カプセル描画用） */
export function groupCompletedRuns(
  days: WeekStreakDay[]
): { start: number; end: number }[] {
  const runs: { start: number; end: number }[] = [];
  let start = -1;
  for (let i = 0; i < days.length; i++) {
    if (days[i]!.done) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      runs.push({ start, end: i - 1 });
      start = -1;
    }
  }
  if (start >= 0) runs.push({ start, end: days.length - 1 });
  return runs;
}
