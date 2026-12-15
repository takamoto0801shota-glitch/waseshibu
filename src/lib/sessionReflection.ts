/**
 * Slice 1 retention loop (product intent):
 * Start → Focus (/session StudyingView) → End recording (outcome + optional note)
 * → light next-day rebook (/book-next). 「集中」= distraction-light timer, not coach content.
 */

export const SESSION_OUTCOMES = ["done", "partial", "missed"] as const;
export type SessionOutcome = (typeof SESSION_OUTCOMES)[number];

export interface SessionReflection {
  id: string;
  /** JST calendar day YYYY-MM-DD */
  date: string;
  recordedAt: string;
  outcome: SessionOutcome;
  /** Optional one-line note (trimmed, capped) */
  note: string;
  studyMinutes: number;
}

const NOTE_MAX = 120;
const KEEP_MAX = 120;

export function isSessionOutcome(value: unknown): value is SessionOutcome {
  return (
    typeof value === "string" &&
    (SESSION_OUTCOMES as readonly string[]).includes(value)
  );
}

export function normalizeSessionReflection(
  raw: unknown
): SessionReflection | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id.trim() : "";
  const date = typeof row.date === "string" ? row.date.trim() : "";
  const recordedAt =
    typeof row.recordedAt === "string" ? row.recordedAt.trim() : "";
  if (!id || !date || !recordedAt) return null;
  if (!isSessionOutcome(row.outcome)) return null;
  const noteRaw = typeof row.note === "string" ? row.note.trim() : "";
  const studyMinutes =
    typeof row.studyMinutes === "number" && Number.isFinite(row.studyMinutes)
      ? Math.max(0, Math.floor(row.studyMinutes))
      : 0;
  return {
    id,
    date,
    recordedAt,
    outcome: row.outcome,
    note: noteRaw.slice(0, NOTE_MAX),
    studyMinutes,
  };
}

export function normalizeSessionReflections(
  raw: unknown
): SessionReflection[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, SessionReflection>();
  for (const item of raw) {
    const row = normalizeSessionReflection(item);
    if (!row) continue;
    const prev = byId.get(row.id);
    if (!prev || prev.recordedAt < row.recordedAt) {
      byId.set(row.id, row);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .slice(0, KEEP_MAX);
}

/** Merge reflection lists by id; keep newest recordedAt. Cap length. */
export function mergeSessionReflectionsPreferNewest(
  ...lists: (SessionReflection[] | null | undefined)[]
): SessionReflection[] {
  const byId = new Map<string, SessionReflection>();
  for (const list of lists) {
    if (!list?.length) continue;
    for (const row of list) {
      const next = normalizeSessionReflection(row);
      if (!next) continue;
      const prev = byId.get(next.id);
      if (!prev || prev.recordedAt < next.recordedAt) {
        byId.set(next.id, next);
      }
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .slice(0, KEEP_MAX);
}

export function createSessionReflectionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `sr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function clampSessionNote(note: string): string {
  return note.trim().slice(0, NOTE_MAX);
}
