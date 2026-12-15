import { STUDY_SPLIT_STORAGE_KEY } from "./constants";
import type { StudySplitRow, StudySplitSessionState } from "./types";

function isRow(value: unknown): value is StudySplitRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<StudySplitRow>;
  if (
    typeof row.id !== "string" ||
    typeof row.minutesFromNow !== "number" ||
    (row.subjectId != null && typeof row.subjectId !== "string") ||
    typeof row.customSubject !== "string"
  ) {
    return false;
  }
  return true;
}

function normalizeRow(row: StudySplitRow): StudySplitRow {
  const minutesFromNow = row.minutesFromNow;
  const fireAtMs =
    typeof row.fireAtMs === "number" && Number.isFinite(row.fireAtMs)
      ? row.fireAtMs
      : Date.now() + minutesFromNow * 60_000;
  return {
    id: row.id,
    minutesFromNow,
    fireAtMs,
    subjectId: row.subjectId ?? null,
    customSubject: row.customSubject ?? "",
  };
}

function parseState(raw: string | null): StudySplitSessionState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<StudySplitSessionState>;
    if (
      typeof data.userId !== "string" ||
      typeof data.sessionStartedAt !== "number" ||
      typeof data.updatedAt !== "number" ||
      !Array.isArray(data.rows)
    ) {
      return null;
    }
    const rows = data.rows.filter(isRow).map(normalizeRow);
    return {
      userId: data.userId,
      sessionStartedAt: data.sessionStartedAt,
      updatedAt: data.updatedAt,
      rows,
    };
  } catch {
    return null;
  }
}

export function loadStudySplitState(
  userId: string,
  sessionStartedAt: number | null
): StudySplitSessionState | null {
  if (typeof window === "undefined" || sessionStartedAt == null) return null;
  try {
    const parsed = parseState(localStorage.getItem(STUDY_SPLIT_STORAGE_KEY));
    if (!parsed) return null;
    if (parsed.userId !== userId) return null;
    if (parsed.sessionStartedAt !== sessionStartedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStudySplitState(
  state: StudySplitSessionState
): void {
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
