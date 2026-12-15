/** 「この後やる勉強の予定」— localStorage 共有 */

export type AfterTaskRow = {
  subjectId: string | null;
  text: string;
};

export const BREAK_AFTER_TASKS_STORAGE_KEY = "astrofocus:break-after-tasks-v2";
const LEGACY_STORAGE_KEY = "astrofocus:break-after-tasks";
export const BREAK_AFTER_TASKS_SYNC_EVENT = "astrofocus:break-after-tasks-change";
export const BREAK_AFTER_TASKS_ROW_COUNT = 3;
export const BREAK_AFTER_TASKS_TEXT_MAX = 16;

/** 科目シート「その他」（プロフィール科目外） */
export const AFTER_TASK_OTHER_SUBJECT_ID = "__other__";

export function isAfterTaskOtherSubjectId(id: string | null | undefined): boolean {
  return id === AFTER_TASK_OTHER_SUBJECT_ID;
}

export function emptyAfterTaskRows(): AfterTaskRow[] {
  return Array.from({ length: BREAK_AFTER_TASKS_ROW_COUNT }, () => ({
    subjectId: null,
    text: "",
  }));
}

export function normalizeAfterTaskRows(raw: unknown): AfterTaskRow[] {
  const base = emptyAfterTaskRows();
  if (!Array.isArray(raw)) return base;
  for (let i = 0; i < BREAK_AFTER_TASKS_ROW_COUNT; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<AfterTaskRow>;
    base[i] = {
      subjectId:
        typeof row.subjectId === "string" && row.subjectId
          ? row.subjectId
          : null,
      text:
        typeof row.text === "string"
          ? row.text.slice(0, BREAK_AFTER_TASKS_TEXT_MAX)
          : "",
    };
  }
  return base;
}

export function readAfterTaskRows(): AfterTaskRow[] {
  if (typeof window === "undefined") return emptyAfterTaskRows();
  try {
    const raw = localStorage.getItem(BREAK_AFTER_TASKS_STORAGE_KEY);
    if (raw) return normalizeAfterTaskRows(JSON.parse(raw));

    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy?.trim()) {
      const rows = emptyAfterTaskRows();
      rows[0] = {
        subjectId: null,
        text: legacy.trim().slice(0, BREAK_AFTER_TASKS_TEXT_MAX),
      };
      return rows;
    }
  } catch {
    /* ignore */
  }
  return emptyAfterTaskRows();
}

export function writeAfterTaskRows(rows: AfterTaskRow[]): void {
  if (typeof window === "undefined") return;
  try {
    const normalized = normalizeAfterTaskRows(rows);
    const hasContent = normalized.some((r) => r.subjectId || r.text.trim());
    if (hasContent) {
      localStorage.setItem(
        BREAK_AFTER_TASKS_STORAGE_KEY,
        JSON.stringify(normalized)
      );
    } else {
      localStorage.removeItem(BREAK_AFTER_TASKS_STORAGE_KEY);
    }
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** 科目＋やることが揃った行が1つ以上あるか */
export function hasCompleteAfterTaskRow(
  rows: AfterTaskRow[] = readAfterTaskRows()
): boolean {
  return rows.some((row) => Boolean(row.subjectId && row.text.trim()));
}
