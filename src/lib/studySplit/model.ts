import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import {
  STUDY_SPLIT_DEFAULT_MINUTES,
  STUDY_SPLIT_MAX_MINUTES,
  STUDY_SPLIT_MAX_ROWS,
  STUDY_SPLIT_MIN_MINUTES,
} from "./constants";
import type { StudySplitRow } from "./types";

export function createStudySplitId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `split-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function clampStudySplitMinutes(value: number): number {
  if (!Number.isFinite(value)) return STUDY_SPLIT_DEFAULT_MINUTES;
  return Math.max(
    STUDY_SPLIT_MIN_MINUTES,
    Math.min(STUDY_SPLIT_MAX_MINUTES, Math.round(value))
  );
}

export function minutesFromFireAt(
  fireAtMs: number,
  nowMs: number = Date.now()
): number {
  return clampStudySplitMinutes(Math.ceil((fireAtMs - nowMs) / 60_000));
}

export function fireAtFromMinutes(
  minutesFromNow: number,
  nowMs: number = Date.now()
): number {
  return nowMs + clampStudySplitMinutes(minutesFromNow) * 60_000;
}

export function createDefaultStudySplitRow(
  minutesFromNow: number = STUDY_SPLIT_DEFAULT_MINUTES,
  nowMs: number = Date.now()
): StudySplitRow {
  const minutes = clampStudySplitMinutes(minutesFromNow);
  return {
    id: createStudySplitId(),
    minutesFromNow: minutes,
    fireAtMs: fireAtFromMinutes(minutes, nowMs),
    subjectId: null,
    customSubject: "",
  };
}

/** 保存済み行を「いま」基準の表示分数へ揃える */
export function refreshStudySplitRowsForDisplay(
  rows: StudySplitRow[],
  nowMs: number = Date.now()
): StudySplitRow[] {
  return sortStudySplitRows(
    rows.map((row) => {
      const fireAtMs =
        Number.isFinite(row.fireAtMs) && row.fireAtMs > 0
          ? row.fireAtMs
          : fireAtFromMinutes(row.minutesFromNow, nowMs);
      return {
        ...row,
        fireAtMs,
        minutesFromNow: minutesFromFireAt(fireAtMs, nowMs),
      };
    })
  ).filter((row) => row.fireAtMs > nowMs + 500);
}

export function sortStudySplitRows(rows: StudySplitRow[]): StudySplitRow[] {
  return [...rows].sort((a, b) => {
    const aKey = a.fireAtMs || a.minutesFromNow;
    const bKey = b.fireAtMs || b.minutesFromNow;
    if (aKey !== bKey) return aKey - bKey;
    return a.id.localeCompare(b.id);
  });
}

/** 保存直前: 入力分数 → fireAtMs を確定 */
export function sanitizeStudySplitRows(
  rows: StudySplitRow[],
  nowMs: number = Date.now()
): StudySplitRow[] {
  const cleaned = rows.slice(0, STUDY_SPLIT_MAX_ROWS).map((row) => {
    const minutesFromNow = clampStudySplitMinutes(row.minutesFromNow);
    return {
      ...row,
      id: row.id || createStudySplitId(),
      minutesFromNow,
      fireAtMs: fireAtFromMinutes(minutesFromNow, nowMs),
      subjectId: row.subjectId?.trim() ? row.subjectId.trim() : null,
      customSubject: (row.customSubject ?? "").trim().slice(0, 40),
    };
  });
  return sortStudySplitRows(cleaned);
}

/** タイムライン上の相対位置 0..1（単一行は上部寄り） */
export function studySplitTimelinePositions(
  rows: StudySplitRow[]
): number[] {
  const sorted = sortStudySplitRows(rows);
  if (sorted.length === 0) return [];
  if (sorted.length === 1) return [0.12];

  const minutes = sorted.map((r) => r.minutesFromNow);
  const min = minutes[0]!;
  const max = minutes[minutes.length - 1]!;
  const span = Math.max(1, max - min);

  return minutes.map((m, index) => {
    const raw = (m - min) / span;
    const base = 0.04 + raw * 0.92;
    return Math.min(0.96, base + index * 0.0001);
  });
}

export function resolveStudySplitSubjectLabel(
  row: StudySplitRow,
  subjects: { id: string; name: string }[],
  translateName: (name: string) => string,
  fallback: string,
  /** 「その他」ラベル（勉強内容シートと同じ id のとき） */
  otherLabel?: string
): string {
  const custom = row.customSubject.trim();
  if (custom) return custom;
  if (row.subjectId) {
    if (isAfterTaskOtherSubjectId(row.subjectId) && otherLabel) {
      return otherLabel;
    }
    const found = subjects.find((s) => s.id === row.subjectId);
    if (found) return translateName(found.name);
  }
  return fallback;
}
