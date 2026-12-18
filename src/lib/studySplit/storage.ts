import { STUDY_SPLIT_STORAGE_KEY } from "./constants";
import { clampStudySplitGapMinutes, normalizeStudySplitKind } from "./model";
import type { StudySplitRow, StudySplitSessionState } from "./types";

type LegacyRow = Partial<StudySplitRow> & {
  /** 旧フィールド: あと何分後 → duration として読み替える */
  minutesFromNow?: number;
};

function readDurationMinutes(row: LegacyRow): number | null {
  if (typeof row.durationMinutes === "number") return row.durationMinutes;
  if (typeof row.minutesFromNow === "number") return row.minutesFromNow;
  return null;
}

function isRow(value: unknown): value is LegacyRow {
  if (!value || typeof value !== "object") return false;
  const row = value as LegacyRow;
  if (typeof row.id !== "string") return false;
  if (readDurationMinutes(row) == null) return false;
  if (row.subjectId != null && typeof row.subjectId !== "string") return false;
  if (row.customSubject != null && typeof row.customSubject !== "string") {
    return false;
  }
  if (row.kind != null && row.kind !== "study" && row.kind !== "break") {
    return false;
  }
  return true;
}

function normalizeRow(row: LegacyRow): StudySplitRow {
  const durationMinutes = readDurationMinutes(row) ?? 40;
  const fireAtMs =
    typeof row.fireAtMs === "number" && Number.isFinite(row.fireAtMs)
      ? row.fireAtMs
      : 0;
  const kind = normalizeStudySplitKind(row.kind);
  const isBreak = kind === "break";
  return {
    id: row.id!,
    durationMinutes,
    // 空き調整は廃止。旧データにあっても常に 0。
    gapBeforeMinutes: clampStudySplitGapMinutes(0),
    fireAtMs,
    kind,
    subjectId: isBreak ? null : (row.subjectId ?? null),
    customSubject: isBreak ? "" : (row.customSubject ?? ""),
  };
}

function parseState(raw: string | null): StudySplitSessionState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<StudySplitSessionState>;
    if (
      typeof data.userId !== "string" ||
      typeof data.updatedAt !== "number" ||
      !Array.isArray(data.rows)
    ) {
      return null;
    }
    const sessionStartedAt =
      typeof data.sessionStartedAt === "number" &&
      Number.isFinite(data.sessionStartedAt)
        ? data.sessionStartedAt
        : null;
    const rows = data.rows.filter(isRow).map(normalizeRow);
    return {
      userId: data.userId,
      sessionStartedAt,
      updatedAt: data.updatedAt,
      rows,
    };
  } catch {
    return null;
  }
}

/**
 * ユーザー単位で読む（セッション紐づけなし＝勉強内容と同じ寿命）。
 */
export function loadStudySplitState(
  userId: string
): StudySplitSessionState | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = parseState(localStorage.getItem(STUDY_SPLIT_STORAGE_KEY));
    if (!parsed) return null;
    if (parsed.userId !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hasSavedStudySplitPlan(userId: string): boolean {
  const state = loadStudySplitState(userId);
  return Boolean(state?.rows?.length);
}

export function saveStudySplitState(state: StudySplitSessionState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STUDY_SPLIT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* quota / private mode */
  }
}

export function clearStudySplitState(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STUDY_SPLIT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
