/**
 * Slice 3: last successful pickup booking → soft defaults for time + study content.
 * Survives home-return task wipe. No Push / schedule path changes.
 */

import {
  emptyAfterTaskRows,
  hasAfterTaskBody,
  hasCompleteAfterTaskRow,
  normalizeAfterTaskRows,
  type AfterTaskRow,
} from "@/lib/breakAfterTasks";

export const DEFAULT_BOOKING_HOUR = 19;
export const DEFAULT_BOOKING_MINUTE = 0;

export type StudyBookingMemory = {
  hour: number;
  minute: number;
  tasks: AfterTaskRow[];
  /** ISO timestamp of last successful book */
  updatedAt: string;
};

function clampHour(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_BOOKING_HOUR;
  return Math.min(23, Math.max(0, Math.floor(n)));
}

function clampMinute(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_BOOKING_MINUTE;
  return Math.min(59, Math.max(0, Math.floor(n)));
}

export function normalizeStudyBookingMemory(
  raw: unknown
): StudyBookingMemory | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const updatedAt =
    typeof row.updatedAt === "string" ? row.updatedAt.trim() : "";
  if (!updatedAt) return null;
  const hour = clampHour(
    typeof row.hour === "number" ? row.hour : DEFAULT_BOOKING_HOUR
  );
  const minute = clampMinute(
    typeof row.minute === "number" ? row.minute : DEFAULT_BOOKING_MINUTE
  );
  const tasks = normalizeAfterTaskRows(row.tasks);
  return { hour, minute, tasks, updatedAt };
}

/** Prefer the memory with the newer updatedAt. */
export function mergeStudyBookingMemoryPreferNewest(
  ...list: (StudyBookingMemory | null | undefined)[]
): StudyBookingMemory | null {
  let best: StudyBookingMemory | null = null;
  for (const item of list) {
    const next = normalizeStudyBookingMemory(item);
    if (!next) continue;
    if (!best || next.updatedAt > best.updatedAt) best = next;
  }
  return best;
}

export function buildStudyBookingMemory(input: {
  hour: number;
  minute: number;
  tasks: AfterTaskRow[];
  now?: Date;
}): StudyBookingMemory {
  return {
    hour: clampHour(input.hour),
    minute: clampMinute(input.minute),
    tasks: normalizeAfterTaskRows(input.tasks),
    updatedAt: (input.now ?? new Date()).toISOString(),
  };
}

export function resolveSuggestedClock(
  memory: StudyBookingMemory | null | undefined
): { hour: number; minute: number; fromMemory: boolean } {
  const normalized = normalizeStudyBookingMemory(memory);
  if (!normalized) {
    return {
      hour: DEFAULT_BOOKING_HOUR,
      minute: DEFAULT_BOOKING_MINUTE,
      fromMemory: false,
    };
  }
  return {
    hour: normalized.hour,
    minute: normalized.minute,
    fromMemory: true,
  };
}

export function memoryHasSuggestableTasks(
  memory: StudyBookingMemory | null | undefined
): boolean {
  const normalized = normalizeStudyBookingMemory(memory);
  if (!normalized) return false;
  return (
    hasCompleteAfterTaskRow(normalized.tasks) ||
    hasAfterTaskBody(normalized.tasks)
  );
}

/** Copy remembered tasks only when current draft is empty. */
export function resolveSuggestedTasks(
  memory: StudyBookingMemory | null | undefined,
  current: AfterTaskRow[] | null | undefined
): AfterTaskRow[] | null {
  const currentRows = current ?? emptyAfterTaskRows();
  if (hasCompleteAfterTaskRow(currentRows) || hasAfterTaskBody(currentRows)) {
    return null;
  }
  if (!memoryHasSuggestableTasks(memory)) return null;
  return normalizeAfterTaskRows(memory!.tasks);
}

export function formatMemoryClockLabel(
  memory: StudyBookingMemory | null | undefined
): string | null {
  const clock = resolveSuggestedClock(memory);
  if (!clock.fromMemory) return null;
  return `${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}`;
}

/** First complete task line for a short UI hint (subject id left to caller). */
export function firstMemoryTaskText(
  memory: StudyBookingMemory | null | undefined
): string | null {
  const normalized = normalizeStudyBookingMemory(memory);
  if (!normalized) return null;
  for (const row of normalized.tasks) {
    if (row.text.trim()) return row.text.trim();
  }
  return null;
}
