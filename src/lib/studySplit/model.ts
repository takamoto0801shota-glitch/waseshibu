import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import {
  STUDY_SPLIT_DEFAULT_BREAK_MINUTES,
  STUDY_SPLIT_DEFAULT_MINUTES,
  STUDY_SPLIT_MAX_MINUTES,
  STUDY_SPLIT_MAX_ROWS,
  STUDY_SPLIT_MIN_MINUTES,
} from "./constants";
import type { StudySplitKind, StudySplitRow } from "./types";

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

export function normalizeStudySplitKind(
  value: unknown
): StudySplitKind {
  return value === "break" ? "break" : "study";
}

export function defaultDurationForKind(kind: StudySplitKind): number {
  return kind === "break"
    ? STUDY_SPLIT_DEFAULT_BREAK_MINUTES
    : STUDY_SPLIT_DEFAULT_MINUTES;
}

/**
 * 行順を保ったまま、開始時刻からの累積で fireAtMs を付ける。
 * 行 i の開始 = sessionStartedAt + sum(duration[0..i-1])
 */
export function applyCumulativeFireAts(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  let cursor = sessionStartedAt;
  return rows.map((row) => {
    const durationMinutes = clampStudySplitMinutes(row.durationMinutes);
    const fireAtMs = cursor;
    cursor += durationMinutes * 60_000;
    return {
      ...row,
      durationMinutes,
      fireAtMs,
    };
  });
}

export function createDefaultStudySplitRow(
  durationMinutes: number = STUDY_SPLIT_DEFAULT_MINUTES,
  kind: StudySplitKind = "study",
  sessionStartedAt: number = Date.now()
): StudySplitRow {
  const minutes = clampStudySplitMinutes(durationMinutes);
  const isBreak = kind === "break";
  return {
    id: createStudySplitId(),
    durationMinutes: minutes,
    fireAtMs: sessionStartedAt,
    kind: isBreak ? "break" : "study",
    subjectId: null,
    customSubject: "",
  };
}

/** 表示用: kind/duration を正規化し、累積 fireAt を付け直す（順序は維持） */
export function refreshStudySplitRowsForDisplay(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  const normalized = rows.map((row) => {
    const kind = normalizeStudySplitKind(row.kind);
    const isBreak = kind === "break";
    return {
      ...row,
      id: row.id || createStudySplitId(),
      kind,
      durationMinutes: clampStudySplitMinutes(row.durationMinutes),
      subjectId: isBreak ? null : (row.subjectId ?? null),
      customSubject: isBreak ? "" : (row.customSubject ?? ""),
      fireAtMs: row.fireAtMs,
    };
  });
  return applyCumulativeFireAts(normalized, sessionStartedAt);
}

/** 保存直前: duration 確定 → 累積 fireAt。順序はユーザー並びのまま */
export function sanitizeStudySplitRows(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  const cleaned = rows.slice(0, STUDY_SPLIT_MAX_ROWS).map((row) => {
    const kind = normalizeStudySplitKind(row.kind);
    const isBreak = kind === "break";
    return {
      ...row,
      id: row.id || createStudySplitId(),
      durationMinutes: clampStudySplitMinutes(row.durationMinutes),
      kind,
      subjectId: isBreak
        ? null
        : row.subjectId?.trim()
          ? row.subjectId.trim()
          : null,
      customSubject: isBreak
        ? ""
        : (row.customSubject ?? "").trim().slice(0, 40),
      fireAtMs: 0,
    };
  });
  return applyCumulativeFireAts(cleaned, sessionStartedAt);
}

export function reorderStudySplitRows(
  rows: StudySplitRow[],
  fromIndex: number,
  toIndex: number
): StudySplitRow[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= rows.length ||
    toIndex >= rows.length
  ) {
    return rows;
  }
  const next = [...rows];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return rows;
  next.splice(toIndex, 0, moved);
  return next;
}

/** タイムライン上の相対位置 0..1（累積時間ベース。単一行は上部寄り） */
export function studySplitTimelinePositions(
  rows: StudySplitRow[]
): number[] {
  if (rows.length === 0) return [];
  if (rows.length === 1) return [0.12];

  const ends: number[] = [];
  let acc = 0;
  for (const row of rows) {
    acc += clampStudySplitMinutes(row.durationMinutes);
    ends.push(acc);
  }
  const max = ends[ends.length - 1] ?? 1;
  const span = Math.max(1, max);

  return ends.map((end, index) => {
    const raw = end / span;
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
  if (normalizeStudySplitKind(row.kind) === "break") {
    return fallback;
  }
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
