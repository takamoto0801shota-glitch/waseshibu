import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import {
  STUDY_SPLIT_DEFAULT_BREAK_MINUTES,
  STUDY_SPLIT_DEFAULT_MINUTES,
  STUDY_SPLIT_LIVE_RAIL_MAX_VISIBLE,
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

/** ライブ予定表のフェーズ（Local Notify の fireAtMs と同じ境界） */
export type StudySplitLivePhase = "upcoming" | "active" | "done";

export type StudySplitLiveRow = {
  row: StudySplitRow;
  phase: StudySplitLivePhase;
  /**
   * 通知／ブロック開始までの分（ceil）。
   * fireAtMs と Local Notifications の発火境界を共有。active/done は 0。
   */
  minutesUntilStart: number;
  /**
   * そのブロックを「あと何分やるか」（ceil(end - now)）。
   * upcoming では duration 全量。done は 0。
   */
  minutesRemainingToDo: number;
};

/**
 * セッション中の予定表ライブ状態。
 * fireAtMs は sanitize / refresh / syncStudySplitLocalNotifications と同じ累積。
 */
export function studySplitLiveRows(
  rows: StudySplitRow[],
  nowMs: number
): StudySplitLiveRow[] {
  return rows.map((row) => {
    const durationMinutes = clampStudySplitMinutes(row.durationMinutes);
    const start = row.fireAtMs;
    const end = start + durationMinutes * 60_000;

    if (nowMs >= end) {
      return {
        row,
        phase: "done" as const,
        minutesUntilStart: 0,
        minutesRemainingToDo: 0,
      };
    }

    if (nowMs >= start) {
      return {
        row,
        phase: "active" as const,
        minutesUntilStart: 0,
        minutesRemainingToDo: Math.max(
          0,
          Math.ceil((end - nowMs) / 60_000)
        ),
      };
    }

    return {
      row,
      phase: "upcoming" as const,
      minutesUntilStart: Math.max(1, Math.ceil((start - nowMs) / 60_000)),
      minutesRemainingToDo: durationMinutes,
    };
  });
}

/**
 * 「このあと」レール用：未完了を上から最大 maxVisible 件。
 * done は除外。並びはカスタマイズ予定表どおり。
 */
export function studySplitLiveRailVisible(
  rows: StudySplitRow[],
  nowMs: number,
  maxVisible: number = STUDY_SPLIT_LIVE_RAIL_MAX_VISIBLE
): StudySplitLiveRow[] {
  return studySplitLiveRows(rows, nowMs)
    .filter((item) => item.phase !== "done")
    .slice(0, Math.max(0, maxVisible));
}
