/**
 * 「始めた」記録。dailyRecords とは別一覧。分数は持たない。
 * 同じ id は先に残った1件だけを残す（二度押し・再送で増えない）。
 */

import type { AfterTaskRow } from "@/lib/breakAfterTasks";
import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import { todayStrLocal } from "@/lib/studyPickup";
import type { StudyPickupReservation } from "@/lib/studyPickup";

export type StudyStart = {
  id: string;
  /** ISO timestamp */
  startedAt: string;
  /** 端末ローカル日付 YYYY-MM-DD */
  date: string;
  content: string;
  subjectId?: string | null;
  /** 予約時刻 HH:MM（任意） */
  scheduledClock?: string | null;
};

const KEEP_MAX = 400;

function isDateStr(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function normalizeStudyStart(raw: unknown): StudyStart | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id.trim() : "";
  const startedAt =
    typeof row.startedAt === "string" ? row.startedAt.trim() : "";
  const date = typeof row.date === "string" ? row.date.trim() : "";
  const content = typeof row.content === "string" ? row.content.trim() : "";
  if (!id || !startedAt || !isDateStr(date)) return null;
  const subjectId =
    typeof row.subjectId === "string" && row.subjectId.trim()
      ? row.subjectId.trim()
      : null;
  const scheduledClock =
    typeof row.scheduledClock === "string" && row.scheduledClock.trim()
      ? row.scheduledClock.trim()
      : null;
  return { id, startedAt, date, content, subjectId, scheduledClock };
}

export function normalizeStudyStarts(raw: unknown): StudyStart[] {
  if (!Array.isArray(raw)) return [];
  return mergeStudyStartsById(raw);
}

/** 同じ id は最初に見つかった行を残す。新しい startedAt で上書きしない。 */
export function mergeStudyStartsById(
  ...lists: (unknown[] | StudyStart[] | null | undefined)[]
): StudyStart[] {
  const byId = new Map<string, StudyStart>();
  for (const list of lists) {
    if (!list?.length) continue;
    for (const item of list) {
      const row = normalizeStudyStart(item);
      if (!row) continue;
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, KEEP_MAX);
}

export function firstStudyStartContent(rows: AfterTaskRow[] | null | undefined): {
  content: string;
  subjectId: string | null;
} {
  if (!rows) return { content: "", subjectId: null };
  for (const row of rows) {
    const text = row.text.trim();
    if (!text) continue;
    return {
      content: text,
      subjectId: row.subjectId,
    };
  }
  return { content: "", subjectId: null };
}

export function formatStudyStartClock(startedAt: string): string {
  const date = new Date(startedAt);
  if (Number.isNaN(date.getTime())) return "";
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function pickupStudyStartId(
  reservation: StudyPickupReservation
): string {
  const hh = String(reservation.hour).padStart(2, "0");
  const mm = String(reservation.minute).padStart(2, "0");
  return `pickup:${reservation.targetDate}:${hh}:${mm}`;
}

export function buildStudyStart(input: {
  id: string;
  content: string;
  subjectId?: string | null;
  scheduledClock?: string | null;
  now?: Date;
}): StudyStart {
  const now = input.now ?? new Date();
  return {
    id: input.id,
    startedAt: now.toISOString(),
    date: todayStrLocal(),
    content: input.content.trim(),
    subjectId: input.subjectId ?? null,
    scheduledClock: input.scheduledClock ?? null,
  };
}

export function studyStartsForDate(
  starts: StudyStart[],
  date: string
): StudyStart[] {
  return starts
    .filter((row) => row.date === date)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function isOtherSubject(id: string | null | undefined): boolean {
  return isAfterTaskOtherSubjectId(id);
}
