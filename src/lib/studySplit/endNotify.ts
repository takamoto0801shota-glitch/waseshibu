import { clampStudySplitMinutes, normalizeStudySplitKind } from "./model";
import type { StudySplitRow } from "./types";

/** ブロック終了ローカル通知1通分（Push 経路には載せない） */
export type StudySplitEndNotify = {
  rowId: string;
  kind: "study" | "break";
  /** ブロック終了時刻＝通知発火（start fireAt + duration） */
  atMs: number;
  durationMinutes: number;
  title: string;
  body: string;
};

export type StudySplitEndNotifyCopy = {
  studyEndedTitle: (minutes: number, subject: string) => string;
  studyEndedTitleGeneric: (minutes: number) => string;
  studyEndedBodyWithBreak: (breakMinutes: number) => string;
  studyEndedBodyNoBreak: string;
  breakEndedTitle: (minutes: number) => string;
  breakEndedBodyWithStudy: (subject: string, studyMinutes: number) => string;
  breakEndedBodyStudyGeneric: (studyMinutes: number) => string;
  breakEndedBodyNoNext: string;
};

function blockEndMs(row: StudySplitRow): number {
  return (
    row.fireAtMs + clampStudySplitMinutes(row.durationMinutes) * 60_000
  );
}

/** この行より後ろで最初の休憩 */
function nextBreakAfter(
  rows: StudySplitRow[],
  index: number
): StudySplitRow | null {
  for (let i = index + 1; i < rows.length; i += 1) {
    const row = rows[i]!;
    if (normalizeStudySplitKind(row.kind) === "break") return row;
  }
  return null;
}

function nextRow(
  rows: StudySplitRow[],
  index: number
): StudySplitRow | null {
  return rows[index + 1] ?? null;
}

/**
 * 各ブロック終了時に鳴らす Local Notify の文面・時刻を組み立てる。
 * fireAtMs はブロック開始（累積）。通知は終了時刻。
 */
export function buildStudySplitEndNotifications(input: {
  rows: StudySplitRow[];
  resolveSubject: (row: StudySplitRow) => string;
  copy: StudySplitEndNotifyCopy;
  nowMs?: number;
}): StudySplitEndNotify[] {
  const now = input.nowMs ?? Date.now();
  const out: StudySplitEndNotify[] = [];

  for (let i = 0; i < input.rows.length; i += 1) {
    const row = input.rows[i]!;
    const kind = normalizeStudySplitKind(row.kind);
    const durationMinutes = clampStudySplitMinutes(row.durationMinutes);
    const atMs = blockEndMs(row);
    if (atMs <= now + 500) continue;

    if (kind === "study") {
      const subject = input.resolveSubject(row).trim();
      const title =
        subject.length > 0
          ? input.copy.studyEndedTitle(durationMinutes, subject)
          : input.copy.studyEndedTitleGeneric(durationMinutes);
      const breakRow = nextBreakAfter(input.rows, i);
      const body = breakRow
        ? input.copy.studyEndedBodyWithBreak(
            clampStudySplitMinutes(breakRow.durationMinutes)
          )
        : input.copy.studyEndedBodyNoBreak;
      out.push({
        rowId: row.id,
        kind: "study",
        atMs,
        durationMinutes,
        title,
        body,
      });
      continue;
    }

    // break end
    const title = input.copy.breakEndedTitle(durationMinutes);
    const following = nextRow(input.rows, i);
    let body = input.copy.breakEndedBodyNoNext;
    if (following && normalizeStudySplitKind(following.kind) === "study") {
      const subject = input.resolveSubject(following).trim();
      const studyMinutes = clampStudySplitMinutes(following.durationMinutes);
      body =
        subject.length > 0
          ? input.copy.breakEndedBodyWithStudy(subject, studyMinutes)
          : input.copy.breakEndedBodyStudyGeneric(studyMinutes);
    } else if (
      following &&
      normalizeStudySplitKind(following.kind) === "break"
    ) {
      body = input.copy.studyEndedBodyWithBreak(
        clampStudySplitMinutes(following.durationMinutes)
      );
    }
    out.push({
      rowId: row.id,
      kind: "break",
      atMs,
      durationMinutes,
      title,
      body,
    });
  }

  return out;
}
