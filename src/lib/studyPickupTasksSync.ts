import {
  BREAK_AFTER_TASKS_SYNC_EVENT,
  emptyAfterTaskRows,
  hasAfterTaskBody,
  hasCompleteAfterTaskRow,
  normalizeAfterTaskRows,
  readAfterTaskRows,
  writeAfterTaskRows,
  type AfterTaskRow,
} from "@/lib/breakAfterTasks";
import {
  refreshCrisisNoReturnMessage,
  refreshFreeTimePushMessages,
  refreshStudyPickupPushMessage,
} from "@/lib/notifications/notificationService";

/** 完成行がある候補を優先（空の hydrate で消さない） */
export function preferCompleteAfterTaskRows(
  ...candidates: (AfterTaskRow[] | null | undefined)[]
): AfterTaskRow[] {
  for (const candidate of candidates) {
    if (
      candidate &&
      (hasCompleteAfterTaskRow(candidate) || hasAfterTaskBody(candidate))
    ) {
      return normalizeAfterTaskRows(candidate);
    }
  }
  for (const candidate of candidates) {
    if (candidate) return normalizeAfterTaskRows(candidate);
  }
  return emptyAfterTaskRows();
}

/**
 * 勉強内容を localStorage / 通知本文へ反映。
 * force なしで空を渡したときは、既存の完成内容を消さない（タイマー終了後の復元対策）。
 */
export function syncStudyPickupTasksSideEffects(
  rows: AfterTaskRow[],
  options?: { force?: boolean }
): void {
  const normalized = normalizeAfterTaskRows(rows);
  const incomingReady =
    hasCompleteAfterTaskRow(normalized) || hasAfterTaskBody(normalized);
  if (!options?.force && !incomingReady) {
    const kept = preferCompleteAfterTaskRows(readAfterTaskRows());
    if (hasCompleteAfterTaskRow(kept) || hasAfterTaskBody(kept)) {
      refreshCrisisNoReturnMessage();
      refreshFreeTimePushMessages();
      refreshStudyPickupPushMessage();
      return;
    }
  }

  writeAfterTaskRows(normalized);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(BREAK_AFTER_TASKS_SYNC_EVENT, { detail: normalized })
    );
  }
  refreshCrisisNoReturnMessage();
  refreshFreeTimePushMessages();
  refreshStudyPickupPushMessage();
}

/** ホーム戻りなど、明示的に空にするとき */
export function clearStudyPickupTasksSideEffects(): void {
  syncStudyPickupTasksSideEffects(emptyAfterTaskRows(), { force: true });
}
