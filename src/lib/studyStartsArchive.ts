import { mergeStudyStartsById, type StudyStart } from "@/lib/studyStarts";

const ARCHIVE_PREFIX = "astrofocus:study-starts-archive:v1:";

function archiveKey(uid: string): string {
  return `${ARCHIVE_PREFIX}${uid}`;
}

type StudyStartsArchivePayload = {
  savedAt: number;
  studyStarts: StudyStart[];
};

/** 「始めた」記録を専用キーへ退避（空クラウド上書きでも消えない） */
export function archiveStudyStarts(
  uid: string,
  starts: StudyStart[] | null | undefined
): void {
  if (typeof window === "undefined" || !uid) return;
  try {
    const prev = loadArchivedStudyStarts(uid);
    const merged = mergeStudyStartsById(prev, starts);
    if (merged.length === 0) return;
    const payload: StudyStartsArchivePayload = {
      savedAt: Date.now(),
      studyStarts: merged,
    };
    window.localStorage.setItem(archiveKey(uid), JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

export function loadArchivedStudyStarts(uid: string): StudyStart[] {
  if (typeof window === "undefined" || !uid) return [];
  try {
    const raw = window.localStorage.getItem(archiveKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StudyStartsArchivePayload>;
    if (!Array.isArray(parsed?.studyStarts)) return [];
    return mergeStudyStartsById(parsed.studyStarts);
  } catch {
    return [];
  }
}
