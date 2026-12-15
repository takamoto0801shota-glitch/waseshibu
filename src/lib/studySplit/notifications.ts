/**
 * 勉強区切り通知 — Capacitor Local Notifications のみ。
 *
 * ## 経路選択（2026-12-15）
 * - **採用**: `NotificationProvider.scheduleLocal` / `cancelLocal`
 *   （`CapNativeHost` がネイティブ時に Capacitor provider へ差し替え済み）
 * - **不採用**: サーバー Push / `scheduled_pushes` / ladder prepare・dispatch
 *
 * ## 理由
 * 1. `.cursor/rules/push-delivery-lock.mdc` — 到達済みの予約・ラダー経路を
 *    明示依頼なしに触らない。区切りはユーザー任意の中盤リマインダーで、
 *    お迎え／自由時間ラダーとは別系統。
 * 2. 既存 Local API で ID 単位の cancel→schedule ができ、二重予約を防げる。
 * 3. Web では scheduleLocal が no-op（false）。UI・永続化は動き、端末通知は
 *    ネイティブ時のみ。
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
import { getNotificationProvider } from "@/lib/notifications/notificationService";
import {
  STUDY_SPLIT_LOCAL_ID_BASE,
  STUDY_SPLIT_MAX_ROWS,
} from "./constants";
import { sanitizeStudySplitRows } from "./model";
import type { StudySplitRow } from "./types";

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

export type StudySplitNotifyCopy = {
  title: string;
  bodyForSubject: (subject: string) => string;
  bodyGeneric: string;
  untitledSubject: string;
  titleBreak: string;
  bodyBreak: string;
};

/**
 * 現在の区切り行をローカル通知へ反映する。
 * fireAt は sessionStartedAt からの累積（各ブロック開始）。
 * @returns 実際に schedule できた件数（ネイティブ＋権限あり時）
 */
export async function syncStudySplitLocalNotifications(input: {
  rows: StudySplitRow[];
  sessionStartedAt: number;
  nowMs?: number;
  resolveSubject: (row: StudySplitRow) => string;
  copy: StudySplitNotifyCopy;
}): Promise<number> {
  const provider = getNotificationProvider();
  await cancelStudySplitLocalNotifications();

  if (!provider.scheduleLocal) return 0;

  const now = input.nowMs ?? Date.now();
  const rows = sanitizeStudySplitRows(
    input.rows,
    input.sessionStartedAt
  ).filter((row) => row.fireAtMs > now + 500);

  let scheduled = 0;
  let earliestAllowed = now + 1_500;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]!;
    const atMs = Math.max(row.fireAtMs, earliestAllowed);
    earliestAllowed = atMs + NOTIFICATION_MIN_GAP_MS;

    const isBreak = row.kind === "break";
    const subject = isBreak ? "" : input.resolveSubject(row).trim();
    const title = isBreak ? input.copy.titleBreak : input.copy.title;
    const body = isBreak
      ? input.copy.bodyBreak
      : subject.length > 0
        ? input.copy.bodyForSubject(subject)
        : input.copy.bodyGeneric;

    const ok = await provider.scheduleLocal({
      id: STUDY_SPLIT_LOCAL_ID_BASE + i,
      title,
      body,
      atMs,
      extra: {
        kind: isBreak ? "study_split_break" : "study_split",
        splitId: row.id,
        fireAtMs: atMs,
        durationMinutes: row.durationMinutes,
      },
    });
    if (ok) scheduled += 1;
  }

  return scheduled;
}
