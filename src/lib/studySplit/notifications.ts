/**
 * 勉強区切り通知 — Capacitor Local Notifications のみ。
 *
 * ## 経路選択（2026-12-15）
 * - **採用**: `NotificationProvider.scheduleLocal` / `cancelLocal`
 *   （`CapNativeHost` がネイティブ時に Capacitor provider へ差し替え済み）
 * - **不採用**: サーバー Push / `scheduled_pushes` / ladder prepare・dispatch
 *
 * ## 発火タイミング（AR-19）
 * - 各ブロックの**終了時刻**（start fireAtMs + duration）
 * - 勉強終了／休憩終了で文言を分岐（`buildStudySplitEndNotifications`）
 *
 * ## no-spam
 * - 行上限 `STUDY_SPLIT_MAX_ROWS`（8）
 * - 発火は `NOTIFICATION_MIN_GAP_MS`（7s）以上空けてずらす
 * - 保存のたびに当該 ID 帯を全キャンセルしてから未来分だけ再予約
 * - セッション終了／ホーム戻り相当では必ず cancel
 *
 * Push 経路の schedule / cancel / fence / reconcile には接続しない。
 */

import { NOTIFICATION_MIN_GAP_MS } from "@/lib/notifications/leadWarningTiming";
import {
  ensureNotificationReady,
  getNotificationProvider,
} from "@/lib/notifications/notificationService";
import {
  STUDY_SPLIT_LOCAL_ID_BASE,
  STUDY_SPLIT_MAX_ROWS,
} from "./constants";
import {
  buildStudySplitEndNotifications,
  type StudySplitEndNotifyCopy,
} from "./endNotify";
import { sanitizeStudySplitRows } from "./model";
import type { StudySplitRow } from "./types";

export type { StudySplitEndNotifyCopy as StudySplitNotifyCopy } from "./endNotify";

export function studySplitLocalNotificationIds(): number[] {
  return Array.from(
    { length: STUDY_SPLIT_MAX_ROWS },
    (_, i) => STUDY_SPLIT_LOCAL_ID_BASE + i
  );
}

export async function cancelStudySplitLocalNotifications(): Promise<void> {
  const provider = getNotificationProvider();
  if (!provider.cancelLocal) return;
  await provider.cancelLocal(studySplitLocalNotificationIds());
}

/**
 * 現在の区切り行をローカル通知へ反映する。
 * 各ブロック終了時刻に1通（文言は endNotify）。
 * @returns 実際に schedule できた件数（ネイティブ＋権限あり時）
 */
export async function syncStudySplitLocalNotifications(input: {
  rows: StudySplitRow[];
  sessionStartedAt: number;
  nowMs?: number;
  resolveSubject: (row: StudySplitRow) => string;
  copy: StudySplitEndNotifyCopy;
}): Promise<number> {
  // CapNativeHost 差し替え前は scheduleLocal が無い。短く待つ
  let provider = getNotificationProvider();
  if (!provider.scheduleLocal) {
    for (let i = 0; i < 8; i += 1) {
      await new Promise((r) => setTimeout(r, 120));
      provider = getNotificationProvider();
      if (provider.scheduleLocal) break;
    }
  }

  await cancelStudySplitLocalNotifications();

  if (!provider.scheduleLocal) return 0;

  // 権限未取得だと schedule が静かに失敗する
  const ready = await ensureNotificationReady();
  if (!ready) return 0;

  const now = input.nowMs ?? Date.now();
  const rows = sanitizeStudySplitRows(input.rows, input.sessionStartedAt);
  const planned = buildStudySplitEndNotifications({
    rows,
    resolveSubject: input.resolveSubject,
    copy: input.copy,
    nowMs: now,
  });

  let scheduled = 0;
  let earliestAllowed = now + 1_500;

  for (let i = 0; i < planned.length; i += 1) {
    const item = planned[i]!;
    const atMs = Math.max(item.atMs, earliestAllowed);
    earliestAllowed = atMs + NOTIFICATION_MIN_GAP_MS;

    const ok = await provider.scheduleLocal({
      id: STUDY_SPLIT_LOCAL_ID_BASE + i,
      title: item.title,
      body: item.body,
      atMs,
      sound: "default",
      channelId: "astrofocus_study_split",
      extra: {
        kind:
          item.kind === "break"
            ? "study_split_break_end"
            : "study_split_study_end",
        splitId: item.rowId,
        fireAtMs: atMs,
        durationMinutes: item.durationMinutes,
      },
    });
    if (ok) scheduled += 1;
  }

  return scheduled;
}
