import {
  mergeDailyRecordsPreferMax,
} from "@/lib/progressPersist";
import type { DailyRecord } from "@/lib/types";

const ARCHIVE_PREFIX = "astrofocus:daily-records-archive:v1:";

function archiveKey(uid: string): string {
  return `${ARCHIVE_PREFIX}${uid}`;
}

export type DailyRecordsArchivePayload = {
  savedAt: number;
  dailyRecords: DailyRecord[];
};

/** 日次記録を専用キーへ退避（空クラウド上書きでも消えないよう二重保存） */
export function archiveDailyRecords(
  uid: string,
  records: DailyRecord[] | null | undefined
): void {
  if (typeof window === "undefined" || !uid) return;
  try {
    const prev = loadArchivedDailyRecords(uid);
    const merged = mergeDailyRecordsPreferMax(prev, records);
    if (merged.length === 0) return;
    const payload: DailyRecordsArchivePayload = {
      savedAt: Date.now(),
      dailyRecords: merged,
    };
    window.localStorage.setItem(archiveKey(uid), JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

export function loadArchivedDailyRecords(uid: string): DailyRecord[] {
  if (typeof window === "undefined" || !uid) return [];
  try {
    const raw = window.localStorage.getItem(archiveKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<DailyRecordsArchivePayload>;
    if (!Array.isArray(parsed?.dailyRecords)) return [];
    return mergeDailyRecordsPreferMax(parsed.dailyRecords);
  } catch {
    return [];
  }
}
