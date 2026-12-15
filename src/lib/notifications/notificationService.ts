import {
  getFreeTimeFiveMinuteMessage,
  getFreeTimeFiveMinuteBackupMessage,
  getFreeTimeThreeMinuteMessage,
  getFreeTimeThreeMinuteSoftMessage,
  getFreeTimeOneMinuteMessage,
  getFreeTimeOneMinuteSoftMessage,
  getFreeTimeThirtySecondsMessage,
  getFreeTimeEndSoftMessage,
  pickFreeTimeEndMessage,
} from "./freeTimeMessages";
import {
  CRISIS_EXTEND_DELAY_MS,
  CRISIS_NO_RETURN_DELAY_MS,
  EXTEND_RECOMMEND_BEFORE_MS,
  STUDY_PICKUP_EXTEND_RECOMMEND_OFFSET_MS,
  STUDY_PICKUP_CRISIS_FIRST_OFFSET_MS,
  buildCrisisFollowupOffsetsMs,
  clearStableCrisisMessages,
  crisisStepIndexToStage,
  getExtendRecommendMessage,
  getStableCrisisStageMessage,
  pickCrisisExtendMessage,
} from "./crisisMessages";
import {
  EVENT_END_BACKUP_MS,
  LADDER_CATCH_UP_JOIN_MS,
  LADDER_STEP_BACKUP_OFFSET_MS,
  STUDY_PICKUP_HYDRATE_GRACE_MS,
  STUDY_PICKUP_START_BACKUP_MS,
  isPushWindowFullyExpired,
  resolveFutureOnlyStepFires,
  resolveLadderStepFires,
  resolveSchedulableFireAt,
  shouldUseShortFreeTimeLadder,
} from "./leadWarningTiming";
import type { NotificationProvider } from "./types";
import { FREE_TIME_NOTIFICATION_GROUP } from "./types";
import {
  webNotificationProvider,
  purgeLegacyLocalSchedulesOnce,
} from "./webNotificationProvider";
import {
  cancelServerPushGroup,
  cancelServerPushKinds,
  cancelServerPushDedupeKeys,
  ensurePushSubscription,
  purgeServerPushGroup,
  schedulePostCancelSweep,
  scheduleServerPush,
  scheduleServerPushBatch,
  type SchedulePushItem,
} from "@/lib/push/client";
import { emitFreeTimePushDebugBeacon } from "@/lib/push/debugBeacon";
import {
  CRISIS_EXTEND_PUSH_GROUP,
  CRISIS_NO_RETURN_PUSH_GROUP,
  FREE_TIME_PUSH_GROUP,
  STUDY_PICKUP_PUSH_GROUP,
  STUDY_PICKUP_CRISIS_PUSH_GROUP,
  STUDY_PICKUP_PRAISE_PUSH_GROUP,
  STUDY_PUSH_GROUP,
} from "@/lib/push/types";
import {
  buildStudyPickupCrisisMessage,
  buildStudyPickupOnTimePraiseMessage,
  getStudyPickup5minMessage,
  getStudyPickup5minBackupMessage,
  getStudyPickup3minMessage,
  getStudyPickup3minSoftMessage,
  getStudyPickup1minMessage,
  getStudyPickup1minSoftMessage,
  getStudyPickup30sMessage,
  getStudyPickupMessage,
  getStudyPickupStartSoftMessage,
} from "./studyPickupMessages";
import { resolveStudyPickupPushIntent } from "./studyPickupPushIntent";
import {
  clearFreeTimeHomeDiscardSticky,
  getFreeTimePushSessionId,
  isImmediateDiscardFreeTimeReason,
  isUserIntentLadderDiscardReason,
  shouldKeepFreeTimeLadderNearEnd,
  shouldPreserveFreeTimeLadderOnCancelReason,
  shouldProtectLiveFreeTimePush,
  shouldWipeCrisisOnFreeTimeCancel,
} from "./freeTimePushGuard";
import { listSchedulableStudyStartLadderFires } from "./studyStartLadderPlan";
import type { StudyStartLadderSlot } from "./studyStartLadderPlan";
import {
  areRequiredLadderSlotsCovered,
  areSoftLadderSlotsIncomplete,
} from "@/lib/push/ladderBatchCoverage";
import { reservationFireAtMs } from "@/lib/studyPickup";
import {
  decideCrisisWipeContinuation,
  shouldRetainWipeAfterCancelAll,
} from "./crisisWipeGuard";
import {
  doesFtCrisisCoverPickupCrisis,
  SHARED_CRISIS_EVENT_WINDOW_MS,
  SHARED_LADDER_EVENT_WINDOW_MS,
} from "./crisisCoverPolicy";
import {
  afterCrisisExtendScheduleFailure,
  beginCrisisExtendDesire,
  clearCrisisExtendDesire,
  markCrisisExtendSynced,
  nextCrisisExtendSyncAttemptId,
  resolveCrisisExtendUpsertCompletion,
  shouldApplyCrisisExtendServerOp,
  shouldRetryCrisisExtendServerSync,
} from "./crisisExtendSyncPolicy";
import { beginFenceIntent } from "@/lib/push/fence/clientState";
import {
  decidePickupCrisisPurgeAttempt,
  nextPendingAfterPurgeAttempt,
  type PendingPickupCrisisPurge,
} from "./crisisPickupPurgePolicy";

const SUB_RETRY_ATTEMPTS = 3;
const SUB_RETRY_GAP_MS = 1_500;
const SCHEDULE_RETRY_DELAYS_MS = [0, 2_000, 5_000, 15_000, 30_000, 60_000] as const;

/**
 * 失敗しても「予約済み」扱いにせず、短遅延で再試行する。
 * isStale() が true なら途中で打ち切る（世代・アンマウント用）。
 */
export async function retryNotificationSchedule(
  run: () => Promise<boolean>,
  isStale: () => boolean = () => false,
  delaysMs: readonly number[] = SCHEDULE_RETRY_DELAYS_MS
): Promise<boolean> {
  for (let i = 0; i < delaysMs.length; i += 1) {
    const delay = delaysMs[i]!;
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    if (isStale()) return false;
    try {
      if (await run()) return true;
    } catch (error) {
      console.warn("[push] schedule retry attempt failed", error);
    }
  }
  return false;
}

async function ensurePushSubscriptionWithRetry(
  isStale: () => boolean = () => false
): Promise<PushSubscription | null> {
  let sub: PushSubscription | null = null;
  for (let attempt = 0; attempt < SUB_RETRY_ATTEMPTS; attempt += 1) {
    if (isStale()) return null;
    try {
      sub = await ensurePushSubscription();
    } catch {
      sub = null;
    }
    if (sub) return sub;
    if (attempt < SUB_RETRY_ATTEMPTS - 1) {
      await new Promise((r) => setTimeout(r, SUB_RETRY_GAP_MS));
    }
  }
  return null;
}

let activeProvider: NotificationProvider = webNotificationProvider;

/** Capacitor 等へ差し替えるときはここを呼ぶ */
export function setNotificationProvider(provider: NotificationProvider): void {
  activeProvider = provider;
}

export function getNotificationProvider(): NotificationProvider {
  return activeProvider;
}

export async function registerNotifications(): Promise<void> {
  await activeProvider.register();
}

export async function ensureNotificationReady(): Promise<boolean> {
  await activeProvider.register();
  const permission = await activeProvider.requestPermissionIfNeeded();
  return permission === "granted";
}

type FreeTimeDesired = {
  endsAt: number;
  returnUrl: string;
  /** 休憩の設定長さ（ms）。<7分ならコンパクトラダー */
  durationMs: number | null;
} | null;
type StudyEndDesired = {
  endsAt: number;
  title: string;
  body: string;
  returnUrl: string;
} | null;

/** 希望状態。cancel/schedule の競合は世代番号で吸収する */
let freeTimeDesired: FreeTimeDesired = null;
let freeTimeGen = 0;
/** 直前に sync した endsAt。同じなら cancel せず upsert（retry 空窓防止） */
let freeTimeSyncedEndsAt: number | null = null;
/** 書き込み中（部分成功含む）の endsAt。別 endsAt に変わるまでグループ cancel しない */
let freeTimeWritingEndsAt: number | null = null;
/** synced 短絡の時刻。古すぎる／cancel 巻き込み後の偽同期を防ぐ */
let freeTimeSyncedAtMs = 0;
/** soft / soft_backup 欠（必須 ready は妨げない。観測・ログ用） */
let freeTimeSoftIncomplete = false;
/** 同一 endsAt の catch-up resolve 時刻。preparing 再試行で fire_at を滑らせない */
let freeTimeLadderCatchUpEndsAt: number | null = null;
let freeTimeLadderCatchUpAtMs: number | null = null;
/** 危機本命+backup 先取りが欠けている間は preparing のまま */
let freeTimeCrisisIncomplete = false;
/** 危機を先取りした endsAt（E）。null なら未完了扱い */
let freeTimeCrisisSyncedEndsAt: number | null = null;
/** 勉強終了・危機など（FT ラダー完了後は TTL なし short-circuit） */
const SYNCED_SHORTCIRCUIT_TTL_MS = 25_000;
type SyncInFlight = { key: string; promise: Promise<boolean> };
let freeTimeInFlight: SyncInFlight | null = null;
let freeTimeCrisisKey: string | null = null;
/** cancelCrisisNoReturn のたびに上げ、進行中 retry / schedule の復活を止める */
let crisisNoReturnCancelEpoch = 0;
/** cancelFreeTimeNotifications から sync へ渡す理由 */
let freeTimeCancelReason: string | null = null;
/** cancel / 部分失敗のたびに上げ、hooks が「予約済み」誤判定で再予約をサボらないようにする */
let freeTimePushEpoch = 0;
let studyEndDesired: StudyEndDesired = null;
let studyEndGen = 0;
let studyEndSyncedEndsAt: number | null = null;
let studyEndSyncedAtMs = 0;
/** 部分失敗時も残し、同一 endsAt の再試行では cancel しない */
let studyEndWritingEndsAt: number | null = null;

export function getFreeTimePushEpoch(): number {
  return freeTimePushEpoch;
}

function bumpFreeTimePushEpoch(): void {
  freeTimePushEpoch += 1;
}

async function scheduleFreeTimeServerPushes(
  endsAt: number,
  returnUrl: string,
  fiveMinutes: { title: string; body: string },
  threeMinutes: { title: string; body: string },
  oneMinute: { title: string; body: string },
  end: { title: string; body: string },
  isStale: () => boolean = () => false,
  durationMs: number | null = null
): Promise<boolean> {
  if (isStale()) return false;

  const now = Date.now();
  const backup5 = getFreeTimeFiveMinuteBackupMessage();
  const soft3 = getFreeTimeThreeMinuteSoftMessage();
  const soft1 = getFreeTimeOneMinuteSoftMessage();
  const thirty = getFreeTimeThirtySecondsMessage();
  const softEnd = getFreeTimeEndSoftMessage();
  const shortLadder = shouldUseShortFreeTimeLadder(durationMs);

  const slotMeta: Record<
    StudyStartLadderSlot,
    {
      kind: string;
      backupKind: string;
      softKind?: string;
      softBackupKind?: string;
      dedupe: string;
      title: string;
      body: string;
      backupTitle?: string;
      backupBody?: string;
      softTitle?: string;
      softBody?: string;
    }
  > = {
    "5min": {
      kind: "break_five_minutes",
      backupKind: "break_five_minutes_backup",
      dedupe: "5min",
      title: fiveMinutes.title,
      body: fiveMinutes.body,
      backupTitle: backup5.title,
      backupBody: backup5.body,
    },
    "3min": {
      kind: "break_three_minutes",
      backupKind: "break_three_minutes_backup",
      softKind: "break_three_minutes_soft",
      dedupe: "3min",
      title: threeMinutes.title,
      body: threeMinutes.body,
      softTitle: soft3.title,
      softBody: soft3.body,
    },
    "1min": {
      kind: "break_one_minute",
      backupKind: "break_one_minute_backup",
      softKind: "break_one_minute_soft",
      dedupe: "1min",
      title: oneMinute.title,
      body: oneMinute.body,
      softTitle: soft1.title,
      softBody: soft1.body,
    },
    "30s": {
      kind: "break_thirty_seconds",
      backupKind: "break_thirty_seconds_backup",
      dedupe: "30s",
      title: thirty.title,
      body: thirty.body,
    },
    start: {
      kind: "break_end",
      backupKind: "break_end_backup",
      softKind: "break_end_soft",
      softBackupKind: "break_end_soft_backup",
      dedupe: "end",
      title: end.title,
      body: end.body,
      softTitle: softEnd.title,
      softBody: softEnd.body,
    },
  };

  // 単一計画から予約（通常／短休憩の時刻差も plan 側）
  // catchUpAt は同一 endsAt で固定 → preparing 再試行でも catch-up fire_at が滑らない
  const planned = listSchedulableStudyStartLadderFires(endsAt, {
    shortFreeTime: shortLadder,
    now,
    catchUpAt: resolveFreeTimeLadderCatchUpAt(endsAt),
  });

  // 同期済みなら過去定時は触らない（配信済み／予約済みの catch-up 再書き込み防止）
  const alreadySynced = freeTimeSyncedEndsAt === endsAt;
  const items: SchedulePushItem[] = [];

  for (const row of planned) {
    if (alreadySynced && row.intendedAt <= now) {
      continue;
    }
    const meta = slotMeta[row.slot];
    const { fires, def } = row;

    items.push({
      kind: meta.kind,
      groupKey: FREE_TIME_PUSH_GROUP,
      dedupeKey: `${FREE_TIME_PUSH_GROUP}:${meta.dedupe}:${endsAt}`,
      fireAt: fires.primary,
      title: meta.title,
      body: meta.body,
      url: returnUrl,
    });
    if (def.withBackup) {
      items.push({
        kind: meta.backupKind,
        groupKey: FREE_TIME_PUSH_GROUP,
        dedupeKey: `${FREE_TIME_PUSH_GROUP}:${meta.dedupe}-backup:${endsAt}`,
        fireAt: fires.backup,
        title: meta.backupTitle ?? meta.title,
        body: meta.backupBody ?? meta.body,
        url: returnUrl,
      });
    }
    // soft は plan が付けたときだけ（fires.soft == null なら次定時保護で省略）
    if (
      def.withSoft &&
      fires.soft != null &&
      meta.softKind &&
      meta.softTitle &&
      meta.softBody
    ) {
      items.push({
        kind: meta.softKind,
        groupKey: FREE_TIME_PUSH_GROUP,
        dedupeKey: `${FREE_TIME_PUSH_GROUP}:${meta.dedupe}-soft:${endsAt}`,
        fireAt: fires.soft,
        title: meta.softTitle,
        body: meta.softBody,
        url: returnUrl,
      });
      if (def.withSoftBackup && meta.softBackupKind && fires.softBackup != null) {
        items.push({
          kind: meta.softBackupKind,
          groupKey: FREE_TIME_PUSH_GROUP,
          dedupeKey: `${FREE_TIME_PUSH_GROUP}:${meta.dedupe}-soft-backup:${endsAt}`,
          fireAt: fires.softBackup,
          title: meta.softTitle,
          body: meta.softBody,
          url: returnUrl,
        });
      }
    }
  }

  if (isStale()) return false;

  // 延長推奨はラダー成否と独立して T+14s に1回だけ強制予約
  await forceScheduleExtendRecommend({
    eventAt: endsAt,
    returnUrl,
    variant: "free-time",
  });
  if (isStale()) return false;

  if (items.length === 0) {
    emitFreeTimePushDebugBeacon("schedule-batch-skip", {
      reason: "no-items",
      // 空を成功にすると hook が再試行しないので false
      returned: false,
      endsAt,
      itemCount: 0,
      currentGeneration: freeTimeGen,
    });
    return false;
  }

  emitFreeTimePushDebugBeacon("schedule-batch-fetch", {
    url: "/api/push/schedule-batch",
    method: "POST",
    groupKey: FREE_TIME_PUSH_GROUP,
    endsAt,
    itemCount: items.length,
    fireAt: items[0]?.fireAt ?? null,
    fireAtMin: Math.min(...items.map((i) => i.fireAt)),
    fireAtMax: Math.max(...items.map((i) => i.fireAt)),
    currentGeneration: freeTimeGen,
  });
  const batch = await scheduleServerPushBatch(items);
  if (isStale()) return false;

  // 充足は covered（同一イベント sent の other-fire 含む）。書き込み ok とは分離。
  const coveredSet = new Set(batch.coveredDedupeKeys);

  if (!batch.ok) {
    console.warn("[push] free-time: batch incomplete", {
      endsAt,
      okCount: batch.okCount,
      coveredCount: coveredSet.size,
      total: batch.total,
    });
    for (const item of items) {
      if (coveredSet.has(item.dedupeKey)) continue;
      if (isStale()) return false;
      const ok = await scheduleServerPush(item);
      if (!ok) {
        console.warn(`[push] free-time: schedule ${item.kind} failed`);
      } else {
        coveredSet.add(item.dedupeKey);
      }
    }
  }

  // 必須（本命/backup）と任意（soft/soft_backup）を分離。soft 欠だけで失敗にしない
  const coveredKeys = [...coveredSet];
  const required = areRequiredLadderSlotsCovered(items, coveredKeys);
  freeTimeSoftIncomplete = areSoftLadderSlotsIncomplete(items, coveredKeys);
  if (!required.ok) {
    console.warn("[push] free-time: required ladder slots incomplete — will retry", {
      endsAt,
      missing: required.missing.slice(0, 12),
      softIncomplete: freeTimeSoftIncomplete,
    });
  } else if (freeTimeSoftIncomplete) {
    console.warn("[push] free-time: soft slots incomplete (required ready)", {
      endsAt,
    });
  }
  return required.ok;
}

async function syncFreeTimeServerPush(options?: {
  forceRewrite?: boolean;
}): Promise<boolean> {
  const forceRewrite = options?.forceRewrite === true;
  const desired = freeTimeDesired;
  // force は short-circuit する飛行中 sync に相乗りしない
  const key = desired
    ? `${desired.endsAt}:${desired.returnUrl}:${forceRewrite ? "force" : "norm"}`
    : "null";
  if (freeTimeInFlight?.key === key) {
    return freeTimeInFlight.promise;
  }

  // 別 key（cancel vs schedule）は直列化。飛行中 upsert が cancel フェンスをすり抜けないようにする
  const prev = freeTimeInFlight?.promise ?? null;

  const promise = (async (): Promise<boolean> => {
  console.info("[push] free-time: sync start", {
    key,
    endsAt: desired?.endsAt ?? null,
    returnUrl: desired?.returnUrl ?? null,
    forceRewrite,
  });
  emitFreeTimePushDebugBeacon("sync-start", {
    endsAt: desired?.endsAt ?? null,
    nowMs: Date.now(),
  });
  if (prev) {
    try {
      await prev;
    } catch {
      /* ignore */
    }
  }
  // 待ちの間に desired が変わっていたら最新へ委譲（ここでは gen を上げない）
  if (freeTimeDesired !== desired) {
    console.info("[push] free-time: sync interrupt desired-changed", { key });
    return syncFreeTimeServerPush(options);
  }
  // ロック取得後にだけ世代を上げる。待つ側が飛行中ライターを isStale で殺さない
  const gen = ++freeTimeGen;
  const isStale = () => gen !== freeTimeGen;
  if (!desired) {
    // 待ちの間に延長 kick が desired を立てていたら cancel せず最新へ
    if (isStale() || freeTimeDesired != null) {
      emitFreeTimePushDebugBeacon("desired-null", {
        returned: true,
        deferred: freeTimeDesired != null,
        stale: isStale(),
        currentGeneration: freeTimeGen,
        capturedGeneration: gen,
        nowMs: Date.now(),
      });
      if (freeTimeDesired != null) {
        return syncFreeTimeServerPush(options);
      }
      return false;
    }
    emitFreeTimePushDebugBeacon("desired-null", {
      returned: true,
      currentGeneration: freeTimeGen,
      capturedGeneration: gen,
      nowMs: Date.now(),
    });
    freeTimeSyncedEndsAt = null;
    freeTimeWritingEndsAt = null;
    freeTimeSyncedAtMs = 0;
    freeTimeSoftIncomplete = false;
    freeTimeCrisisIncomplete = false;
    freeTimeCrisisSyncedEndsAt = null;
    clearFreeTimeLadderCatchUpAnchor();
    const cancelReason = freeTimeCancelReason ?? "free-time-desired-null";
    try {
      await cancelServerPushGroup(FREE_TIME_PUSH_GROUP, cancelReason);
    } catch {
      /* ignore */
    }
    return false;
  }

  // endsAt 直後でも end/backup が生きている間はグループを消さない
  if (isPushWindowFullyExpired(desired.endsAt, EVENT_END_BACKUP_MS)) {
    emitFreeTimePushDebugBeacon("window-expired", {
      returned: true,
      endsAt: desired.endsAt,
      currentGeneration: freeTimeGen,
      capturedGeneration: gen,
      nowMs: Date.now(),
    });
    freeTimeSyncedEndsAt = null;
    freeTimeWritingEndsAt = null;
    freeTimeSyncedAtMs = 0;
    freeTimeSoftIncomplete = false;
    clearFreeTimeLadderCatchUpAnchor();
    freeTimeCrisisIncomplete = false;
    freeTimeCrisisSyncedEndsAt = null;
    try {
      await cancelServerPushGroup(
        FREE_TIME_PUSH_GROUP,
        "free-time-window-expired"
      );
    } catch {
      /* ignore */
    }
    return false;
  }

  await activeProvider.register();
  const permission = activeProvider.getPermission();
  const permissionGranted = permission === "granted";
  emitFreeTimePushDebugBeacon("permission", {
    permission,
    permissionGranted,
    returned: !permissionGranted,
    endsAt: desired.endsAt,
    nowMs: Date.now(),
  });
  if (!permissionGranted) {
    console.warn("[push] free-time: sync interrupt permission-not-granted");
    return false;
  }
  {
    const stale = isStale();
    emitFreeTimePushDebugBeacon("stale", {
      currentGeneration: freeTimeGen,
      capturedGeneration: gen,
      stale,
      returned: stale,
      phase: "after-permission",
      endsAt: desired.endsAt,
      nowMs: Date.now(),
    });
    if (stale) {
      console.info("[push] free-time: sync interrupt stale", {
        endsAt: desired.endsAt,
        phase: "after-permission",
      });
      return false;
    }
  }

  // 必須スロット完了済みの同一 endsAt は再 upsert しない。
  // soft 欠だけでは short-circuit を壊さない（catch-up 滑り・無限 prepare 防止）。
  // forceRewrite（延長・endsAt 変更など）と必須未完了時だけ通す。
  {
    const shortCircuit =
      !forceRewrite && freeTimeSyncedEndsAt === desired.endsAt;
    emitFreeTimePushDebugBeacon("short-circuit", {
      shortCircuit,
      returned: shortCircuit,
      endsAt: desired.endsAt,
      softIncomplete: freeTimeSoftIncomplete,
      nowMs: Date.now(),
    });
    if (shortCircuit) {
      console.info("[push] free-time: sync short-circuit", {
        endsAt: desired.endsAt,
      });
      return true;
    }
  }

  const fiveMinutes = getFreeTimeFiveMinuteMessage({
    shortFreeTime: shouldUseShortFreeTimeLadder(desired.durationMs),
  });
  const threeMinutes = getFreeTimeThreeMinuteMessage();
  const oneMinute = getFreeTimeOneMinuteMessage();
  const end = pickFreeTimeEndMessage();

  try {
    // cancel より先に購読を確保（空窓で fireAt を逃さない）
    const sub = await ensurePushSubscriptionWithRetry(isStale);
    const hasSubscription = Boolean(sub);
    emitFreeTimePushDebugBeacon("subscription", {
      hasSubscription,
      returned: !hasSubscription,
      endsAt: desired.endsAt,
      nowMs: Date.now(),
    });
    if (isStale()) {
      emitFreeTimePushDebugBeacon("stale", {
        currentGeneration: freeTimeGen,
        capturedGeneration: gen,
        stale: true,
        returned: true,
        phase: "after-subscribe",
        endsAt: desired.endsAt,
        nowMs: Date.now(),
      });
      console.info("[push] free-time: sync interrupt stale", {
        endsAt: desired.endsAt,
        phase: "after-subscribe",
      });
      return false;
    }
    if (!sub) {
      console.warn("[push] free-time: no-sub — 通知は届きません");
      console.warn("[push] free-time: PushSubscription なし — 通知は届きません");
      return false;
    }

    // endsAt が変わったときだけ orphan 掃除。
    // writing/synced が null（リロード復帰）で cancel すると、予約済みの 1分半以降が消える。
    // fence: false — 直後の schedule-batch の self-discard を防ぐ。
    if (
      (freeTimeWritingEndsAt != null &&
        freeTimeWritingEndsAt !== desired.endsAt) ||
      (freeTimeSyncedEndsAt != null && freeTimeSyncedEndsAt !== desired.endsAt)
    ) {
      try {
        await cancelServerPushGroup(
          FREE_TIME_PUSH_GROUP,
          "free-time-orphan-before-write",
          { fence: false }
        );
      } catch {
        /* ignore */
      }
      if (isStale()) {
        emitFreeTimePushDebugBeacon("stale", {
          currentGeneration: freeTimeGen,
          capturedGeneration: gen,
          stale: true,
          phase: "after-orphan-cancel",
          endsAt: desired.endsAt,
        });
        console.info("[push] free-time: sync interrupt stale", {
          endsAt: desired.endsAt,
          phase: "after-orphan-cancel",
        });
        // cancel だけ残す穴を作らない。最新 desired へ委譲（同 endsAt なら書き直す）
        if (freeTimeDesired != null) {
          return syncFreeTimeServerPush();
        }
        return false;
      }
    }
    freeTimeWritingEndsAt = desired.endsAt;

    const ok = await scheduleFreeTimeServerPushes(
      desired.endsAt,
      desired.returnUrl,
      fiveMinutes,
      threeMinutes,
      oneMinute,
      end,
      isStale,
      desired.durationMs
    );
    if (isStale()) {
      emitFreeTimePushDebugBeacon("stale", {
        currentGeneration: freeTimeGen,
        capturedGeneration: gen,
        stale: true,
        phase: "after-batch",
        endsAt: desired.endsAt,
      });
      console.info("[push] free-time: sync interrupt stale", {
        endsAt: desired.endsAt,
        phase: "after-batch",
      });
      // desired 消失（明示 cancel）のときだけ掃除。
      // 別 endsAt の新 sync へ fence cancel すると新 upsert が discard され欠報する。
      if (freeTimeDesired == null) {
        try {
          await cancelServerPushGroup(
            FREE_TIME_PUSH_GROUP,
            "free-time-stale-after-batch"
          );
        } catch {
          /* ignore */
        }
      }
      return false;
    }
    if (ok) {
      freeTimeSyncedEndsAt = desired.endsAt;
      freeTimeSyncedAtMs = Date.now();
      console.info("[push] free-time: sync ok ladder", {
        endsAt: desired.endsAt,
      });
    } else {
      console.warn("[push] free-time: sync ladder incomplete", {
        endsAt: desired.endsAt,
      });
    }
    // 部分失敗時は writingEndsAt を残し、次回 cancel なしで upsert する
    return ok;
  } catch (error) {
    console.warn("[push] free-time: server schedule skipped", error);
    return false;
  }
  })();

  freeTimeInFlight = { key, promise };
  try {
    return await promise;
  } finally {
    if (freeTimeInFlight?.key === key) freeTimeInFlight = null;
  }
}

async function syncStudyEndServerPush(): Promise<boolean> {
  const gen = ++studyEndGen;
  const desired = studyEndDesired;
  const isStale = () => gen !== studyEndGen;

  if (!desired) {
    studyEndSyncedEndsAt = null;
    studyEndSyncedAtMs = 0;
    studyEndWritingEndsAt = null;
    try {
      await cancelServerPushGroup(STUDY_PUSH_GROUP);
    } catch {
      /* ignore */
    }
    return false;
  }

  if (isPushWindowFullyExpired(desired.endsAt, EVENT_END_BACKUP_MS)) {
    studyEndSyncedEndsAt = null;
    studyEndSyncedAtMs = 0;
    studyEndWritingEndsAt = null;
    try {
      await cancelServerPushGroup(STUDY_PUSH_GROUP);
    } catch {
      /* ignore */
    }
    return false;
  }

  await activeProvider.register();
  if (activeProvider.getPermission() !== "granted") return false;
  if (isStale()) return false;

  if (
    studyEndSyncedEndsAt === desired.endsAt &&
    Date.now() - studyEndSyncedAtMs < SYNCED_SHORTCIRCUIT_TTL_MS
  ) {
    return true;
  }

  try {
    // cancel より先に購読確保
    const sub = await ensurePushSubscriptionWithRetry(isStale);
    if (isStale()) return false;
    if (!sub) {
      console.warn("[push] study-end: PushSubscription なし — 通知は届きません");
      return false;
    }

    // 初回／endsAt 変更時のみ cancel。同一 endsAt の部分再試行は upsert のみ
    // fence: false — 直後 upsert の self-discard を防ぐ（FT / お迎えと同じ）
    if (studyEndWritingEndsAt !== desired.endsAt) {
      try {
        await cancelServerPushGroup(STUDY_PUSH_GROUP, "study-end-orphan-before-write", {
          fence: false,
        });
      } catch {
        /* ignore */
      }
      if (isStale()) return false;
    }
    studyEndWritingEndsAt = desired.endsAt;

    const now = Date.now();
    const fires = resolveLadderStepFires(desired.endsAt, now, {
      backupOffsetMs: EVENT_END_BACKUP_MS,
    });
    if (fires == null) {
      studyEndSyncedEndsAt = desired.endsAt;
      studyEndSyncedAtMs = Date.now();
      return true;
    }

    let covered = false;
    const ok = await scheduleServerPush({
      kind: "study_end",
      groupKey: STUDY_PUSH_GROUP,
      dedupeKey: `${STUDY_PUSH_GROUP}:end:${desired.endsAt}`,
      fireAt: fires.primary,
      title: desired.title,
      body: desired.body,
      url: desired.returnUrl,
    });
    if (ok) covered = true;
    else console.warn("[push] study-end: schedule failed");
    if (isStale()) {
      if (studyEndDesired == null) {
        try {
          await cancelServerPushGroup(STUDY_PUSH_GROUP);
        } catch {
          /* ignore */
        }
      }
      return false;
    }
    const okBackup = await scheduleServerPush({
      kind: "study_end_backup",
      groupKey: STUDY_PUSH_GROUP,
      dedupeKey: `${STUDY_PUSH_GROUP}:end-backup:${desired.endsAt}`,
      fireAt: fires.backup,
      title: desired.title,
      body: desired.body,
      url: desired.returnUrl,
    });
    if (okBackup) covered = true;
    else console.warn("[push] study-end: schedule backup failed");
    if (isStale()) {
      if (studyEndDesired == null) {
        try {
          await cancelServerPushGroup(STUDY_PUSH_GROUP);
        } catch {
          /* ignore */
        }
      }
      return false;
    }
    if (covered) {
      studyEndSyncedEndsAt = desired.endsAt;
      studyEndSyncedAtMs = Date.now();
    }
    // 部分失敗時は writingEndsAt を残し、次回 cancel なしで再 upsert
    return covered;
  } catch (error) {
    console.warn("[push] study-end: server schedule skipped", error);
    return false;
  }
}

/** 自由時間終了とお迎え開始が近いときラダーを1本にする（M15: ラダー窓=2分） */
function isSharedLadderEvent(a: number, b: number): boolean {
  return Math.abs(a - b) <= SHARED_LADDER_EVENT_WINDOW_MS;
}

/** 旧 kind が残ると本命+backup 以外に届くので掃除（rewrite 前掃除なので fence なし） */
async function purgeObsoleteCrisisKinds(
  groupKey: string,
  kinds: string[]
): Promise<void> {
  try {
    await cancelServerPushKinds(groupKey, kinds, "purge-crisis-max-2", {
      fence: false,
    });
  } catch {
    /* ignore */
  }
}

type StudyPickupLadderDesired = {
  fireAt: number;
  returnUrl: string;
  /**
   * この fireAt を初めて主張したときの lead（fireAt − now）。
   * 短ラダー判定は残り時間ではなくこの固定値を使う（T が近づいて 1分半を消さない）。
   */
  leadAtScheduleMs: number;
} | null;
type StudyPickupCrisisDesired = {
  /** 予約開始時刻 T。危機は T+offset */
  fireAt: number;
  returnUrl: string;
} | null;

let studyPickupLadderDesired: StudyPickupLadderDesired = null;
let studyPickupCrisisDesired: StudyPickupCrisisDesired = null;
let studyPickupLadderGen = 0;
let studyPickupCrisisGen = 0;
let studyPickupLadderSyncedFireAt: number | null = null;
/** soft / soft_backup 欠（必須 synced は妨げない。観測・ログ用） */
let studyPickupSoftIncomplete = false;
/** 部分失敗時も残し、同一 fireAt の再試行では cancel しない */
let studyPickupLadderWritingFireAt: number | null = null;
/** 同一 fireAt の catch-up resolve 時刻。preparing 再試行で fire_at を滑らせない */
let studyPickupLadderCatchUpFireAt: number | null = null;
let studyPickupLadderCatchUpAtMs: number | null = null;
let studyPickupCrisisSyncedFireAt: number | null = null;
let studyPickupCrisisFullySynced = false;
let studyPickupCrisisSyncedAtMs = 0;
let studyPickupLadderGraceTimer: ReturnType<typeof setTimeout> | null = null;
/**
 * お迎え Push の単一 mutex。
 * schedule / ensure / cancel / crisis を直列化し、
 * 「cancel だけ残って pending が消える」を構造的に防ぐ。
 */
let pickupPushMutex: Promise<unknown> = Promise.resolve();

function withPickupPushLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = pickupPushMutex.then(fn, fn);
  pickupPushMutex = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** 自由時間に寄せたお迎えラダー（自由時間 cancel 時に戻す） */
let deferredPickupLadder: StudyPickupLadderDesired = null;

/**
 * 自由時間通知 — サーバー Web Push のみ予約。
 * @returns 必須ラダー段＋終了がすべてカバーできたか（危機は独立。失敗しても true にしない／落とさない）
 */
/**
 * 送信前準備のスナップショット。
 * requiredReady=true なら必須スロット（本命/backup）が揃っている。
 * softIncomplete は soft / soft_backup 欠（ready 判定には使わない）。
 */
export function getFreeTimeLadderPrepareSnapshot(endsAt: number): {
  requiredReady: boolean;
  softIncomplete: boolean;
  crisisIncomplete: boolean;
} {
  const requiredReady = freeTimeSyncedEndsAt === endsAt;
  return {
    requiredReady,
    softIncomplete: requiredReady ? freeTimeSoftIncomplete : true,
    // ライブ中は危機を先取りしない → prepare を危機で止めない
    crisisIncomplete: false,
  };
}

function resolveFreeTimeLadderCatchUpAt(endsAt: number): number {
  if (
    freeTimeLadderCatchUpEndsAt !== endsAt ||
    freeTimeLadderCatchUpAtMs == null
  ) {
    freeTimeLadderCatchUpEndsAt = endsAt;
    freeTimeLadderCatchUpAtMs = Date.now();
  }
  return freeTimeLadderCatchUpAtMs;
}

function clearFreeTimeLadderCatchUpAnchor(): void {
  freeTimeLadderCatchUpEndsAt = null;
  freeTimeLadderCatchUpAtMs = null;
}

function resolveStudyPickupLadderCatchUpAt(fireAt: number): number {
  if (
    studyPickupLadderCatchUpFireAt !== fireAt ||
    studyPickupLadderCatchUpAtMs == null
  ) {
    studyPickupLadderCatchUpFireAt = fireAt;
    studyPickupLadderCatchUpAtMs = Date.now();
  }
  return studyPickupLadderCatchUpAtMs;
}

function clearStudyPickupLadderCatchUpAnchor(): void {
  studyPickupLadderCatchUpFireAt = null;
  studyPickupLadderCatchUpAtMs = null;
}

function resolveExtendRecommendReturnUrl(returnUrl: string): string {
  if (returnUrl === "/break" || returnUrl.startsWith("/break?")) {
    return "/break?extend=1";
  }
  if (returnUrl === "/session" || returnUrl.startsWith("/session?")) {
    return "/session?extend=1";
  }
  if (
    returnUrl === "/pickup-complete" ||
    returnUrl.startsWith("/pickup-complete?")
  ) {
    return "/pickup-complete?extend=1";
  }
  return returnUrl;
}

/**
 * 延長推奨を T+14s に1回だけ強制予約（危機・完了待ち方針と独立）。
 * 本命が予約不能（窓外）なら付けない。
 */
async function forceScheduleExtendRecommend(options: {
  eventAt: number;
  returnUrl: string;
  variant: "free-time" | "pickup";
}): Promise<boolean> {
  const { eventAt, returnUrl, variant } = options;
  if (!Number.isFinite(eventAt)) return false;
  const now = Date.now();
  const intendedAt =
    eventAt +
    (variant === "pickup"
      ? STUDY_PICKUP_EXTEND_RECOMMEND_OFFSET_MS
      : EXTEND_RECOMMEND_BEFORE_MS);
  const fireAt = resolveSchedulableFireAt(intendedAt, now);
  if (fireAt == null) return false;

  try {
    await activeProvider.register();
    if (activeProvider.getPermission() !== "granted") return false;
    const sub = await ensurePushSubscription();
    if (!sub) return false;

    const recommend = getExtendRecommendMessage();
    const groupKey =
      variant === "pickup" ? STUDY_PICKUP_PUSH_GROUP : FREE_TIME_PUSH_GROUP;
    const kind =
      variant === "pickup"
        ? "study_pickup_extend_recommend"
        : "extend_recommend";
    const ok = await scheduleServerPush({
      kind,
      groupKey,
      dedupeKey: `${groupKey}:extend-recommend:${eventAt}`,
      fireAt,
      title: recommend.title,
      body: recommend.body,
      url: resolveExtendRecommendReturnUrl(returnUrl),
    });
    if (ok) {
      console.info("[push] extend-recommend: forced at T+14s", {
        variant,
        eventAt,
        fireAt,
      });
    }
    return ok;
  } catch (error) {
    console.warn("[push] extend-recommend: force schedule failed", error);
    return false;
  }
}

export async function scheduleFreeTimeNotifications(
  endsAt: number,
  returnUrl = "/session",
  options?: { durationMs?: number | null; forceRewrite?: boolean }
): Promise<boolean> {
  // cancel が先に epoch を上げていたら desired を立て直さない
  const epochAtStart = freeTimePushEpoch;
  const durationMs =
    options?.durationMs != null && Number.isFinite(options.durationMs)
      ? Math.max(0, options.durationMs)
      : null;
  const forceRewrite = options?.forceRewrite === true;
  emitFreeTimePushDebugBeacon("schedule-start", {
    endsAt,
    timerEndsAt: endsAt,
    durationMs,
    nowMs: Date.now(),
  });
  if (isPushWindowFullyExpired(endsAt, EVENT_END_BACKUP_MS)) {
    emitFreeTimePushDebugBeacon("window-expired", {
      returned: true,
      endsAt,
      phase: "scheduleFreeTimeNotifications",
      nowMs: Date.now(),
    });
    return false;
  }

  // ホーム戻り中は新規予約しない（破棄と再準備の競合＝溜め込み防止）
  try {
    const { isIntentionalHomeNavigationAllowed } = await import(
      "@/lib/homeNavigation"
    );
    const { isFreeTimeHomeDiscardSticky } = await import(
      "./freeTimePushGuard"
    );
    if (isIntentionalHomeNavigationAllowed() || isFreeTimeHomeDiscardSticky()) {
      console.info("[push] free-time: skip schedule — intentional home", {
        sticky: isFreeTimeHomeDiscardSticky(),
      });
      return false;
    }
  } catch {
    /* ignore */
  }

  // お迎え開始と終了が近いときはお迎えラダーを残し、自由時間ラダーは張らない（二重防止）。
  // 危機の一本化は scheduleStudyPickupNotification / crisis 側で行う。
  if (epochAtStart !== freeTimePushEpoch) return false;

  try {
    const { useAppStore } = await import("@/store/useAppStore");
    const {
      hasFutureStudyPickupBooking,
      reservationFireAtMs,
    } = await import("@/lib/studyPickup");
    const s = useAppStore.getState();
    // 勉強開始済みなら FT ラダーを張らない（危機・休憩予約の溜め込み防止）
    if (s.isStudying && s.studyingStartedAt != null && s.currentBlock == null) {
      console.info("[push] free-time: skip schedule — already studying");
      return false;
    }
    if (
      hasFutureStudyPickupBooking(s.studyPickup, s.studyPickupAwaitingContinue)
    ) {
      const pickupAt = reservationFireAtMs(s.studyPickup!);
      if (isSharedLadderEvent(endsAt, pickupAt)) {
        console.info(
          "[push] free-time: skip ladder — shared window with pickup",
          { endsAt, pickupAt }
        );
        freeTimeDesired = null;
        freeTimeSyncedEndsAt = null;
        freeTimeWritingEndsAt = null;
        freeTimeSyncedAtMs = 0;
        freeTimeSoftIncomplete = false;
        try {
          await cancelServerPushGroup(
            FREE_TIME_PUSH_GROUP,
            "shared-with-pickup-ladder",
            { fence: false }
          );
        } catch {
          /* ignore */
        }
        // お迎えラダーを必ず張る（両方スキップの欠報を防ぐ）
        await reconcileStudyPickupPushFromStore("shared-ft-skip-ensure-pickup");
        // hooks が再試行し続けないよう成功扱い（お迎え側がラダー担当）
        return true;
      }
    }
  } catch (error) {
    console.warn("[push] free-time: shared-pickup check failed", error);
  }

  // claim は kickFreeTimePushFromStore のみ（prepare 再試行で session を上げない）
  freeTimeDesired = { endsAt, returnUrl, durationMs };
  if (epochAtStart !== freeTimePushEpoch) {
    freeTimeDesired = null;
    return false;
  }
  const ladderOk = await syncFreeTimeServerPush({ forceRewrite });
  if (epochAtStart !== freeTimePushEpoch) {
    if (freeTimeDesired?.endsAt === endsAt) freeTimeDesired = null;
    return false;
  }
  // 危機はライブ休憩中に先取りしない。
  // （先取りするとホーム／勉強開始の cancel 漏れで「関係ない画面」で鳴る）
  // 危機の予約は onFreeTimeAwaitingContinue（完了待ち）だけが行う。
  freeTimeCrisisIncomplete = false;
  freeTimeCrisisSyncedEndsAt = null;
  return ladderOk;
}

/**
 * 勉強終了通知 — サーバー Web Push のみ予約。
 * @returns 終了／backup を1件以上予約できたか
 */
export async function scheduleStudyEndNotification(
  endsAt: number,
  title: string,
  body: string,
  returnUrl = "/session"
): Promise<boolean> {
  const genAtStart = studyEndGen;
  if (isPushWindowFullyExpired(endsAt, EVENT_END_BACKUP_MS)) return false;
  studyEndDesired = { endsAt, title, body, returnUrl };
  if (genAtStart !== studyEndGen) {
    if (studyEndDesired?.endsAt === endsAt) studyEndDesired = null;
    return false;
  }
  return await syncStudyEndServerPush();
}

async function scheduleFreeTimeFromStore(
  reason: string,
  options?: { forceRewrite?: boolean }
): Promise<boolean> {
  try {
    const { useAppStore } = await import("@/store/useAppStore");
    const s = useAppStore.getState();
    if (s.timerEndsAt == null || !Number.isFinite(s.timerEndsAt)) return false;
    const durationMs =
      s.currentBlock?.durationMinutes != null &&
      Number.isFinite(s.currentBlock.durationMinutes)
        ? Math.max(0, s.currentBlock.durationMinutes * 60_000)
        : null;
    const returnUrl =
      s.restFirstPath || s.restFirstSpecialFreeTimeOnly || s.restFirstExtensionActive
        ? "/break?resume=1"
        : "/session?resume=1";
    const forceRewrite = options?.forceRewrite === true;
    console.info("[push] free-time: reschedule from store", {
      reason,
      endsAt: s.timerEndsAt,
      forceRewrite,
    });
    return await scheduleFreeTimeNotifications(s.timerEndsAt, returnUrl, {
      durationMs,
      forceRewrite,
    });
  } catch (error) {
    console.warn("[push] free-time: reschedule from store failed", error);
    return false;
  }
}

/**
 * 自由時間 Push を消す。
 *
 * 速さの不変条件:
 * 1. await する前に desired / gen / epoch を同期的に無効化（in-flight upsert を即 stale）
 * 2. early-proceed / 明示終了はライブ中でもサーバ cancel
 * 3. ライブ保護で弾いたら forceRewrite で再予約（延長後の欠報防止）
 */
export async function cancelFreeTimeNotifications(
  options?: {
    includeServer?: boolean;
    reason?: string;
    force?: boolean;
    /** clearTimer 前の endsAt（無いときは desired/synced/store から推定） */
    endsAt?: number | null;
  }
): Promise<void> {
  const includeServer = options?.includeServer ?? true;
  if (!includeServer) return;
  const reason = options?.reason ?? "free-time-cancel";
  const sessionAtStart = getFreeTimePushSessionId();
  const userIntentDiscard =
    isImmediateDiscardFreeTimeReason(reason) ||
    isUserIntentLadderDiscardReason(reason);

  // 終了間際〜配信窓: ホーム／勉強開始／先に進むでもラダーを残す（30s/ちょうど欠報防止）。
  // invalidate より前に判定（desired/synced を消すと endsAt が分からなくなる）。
  let endsAtHint =
    options?.endsAt ??
    freeTimeDesired?.endsAt ??
    freeTimeSyncedEndsAt ??
    freeTimeWritingEndsAt ??
    freeTimeLadderCatchUpEndsAt;
  if (endsAtHint == null) {
    try {
      const { useAppStore } = await import("@/store/useAppStore");
      const storeEnds = useAppStore.getState().timerEndsAt;
      if (storeEnds != null && Number.isFinite(storeEnds)) {
        endsAtHint = storeEnds;
      }
    } catch {
      /* ignore */
    }
  }
  if (
    shouldPreserveFreeTimeLadderOnCancelReason(reason) &&
    shouldKeepFreeTimeLadderNearEnd(endsAtHint)
  ) {
    console.info("[push] free-time: keep ladder near end — skip cancel", {
      reason,
      endsAtHint,
    });
    // intentional-home で先に sticky が立っていても、残すなら再 schedule 拒否を解く
    if (reason === "intentional-home" || reason === "on-home-path") {
      clearFreeTimeHomeDiscardSticky();
    }
    return;
  }

  // 1) 同期 invalidate — fetch を待つ前に進行中 sync を無効化（鈍さの主因）
  freeTimeDesired = null;
  freeTimeSyncedEndsAt = null;
  freeTimeWritingEndsAt = null;
  freeTimeSyncedAtMs = 0;
  freeTimeSoftIncomplete = false;
  freeTimeCrisisIncomplete = false;
  freeTimeCrisisSyncedEndsAt = null;
  freeTimeCrisisKey = null;
  clearFreeTimeLadderCatchUpAnchor();
  freeTimeGen += 1;
  bumpFreeTimePushEpoch();
  const epochAtCancel = freeTimePushEpoch;

  // ユーザー意思は fence + サーバ cancel を最優先（guard import を待たない）
  if (userIntentDiscard) {
    try {
      await cancelServerPushGroup(
        FREE_TIME_PUSH_GROUP,
        `${reason}-eager`
      );
    } catch (error) {
      console.warn("[push] free-time: eager cancel failed", error);
    }
  }

  let blocked = false;
  try {
    const { useAppStore } = await import("@/store/useAppStore");
    const { isIntentionalHomeNavigationAllowed } = await import(
      "@/lib/homeNavigation"
    );
    const s = useAppStore.getState();
    const intentionalHomeAllowed = isIntentionalHomeNavigationAllowed();
    blocked = shouldProtectLiveFreeTimePush(s, {
      force: options?.force,
      reason,
      intentionalHomeAllowed,
      sessionAtStart,
    });
  } catch (error) {
    console.warn(
      "[push] free-time: cancel guard failed — falling through",
      error
    );
  }

  // ライブ保護で弾いたら必ず force 再予約（eager cancel 済みでも復元）。
  // 完了待ち系 USER_INTENT も延長ライブ中はここへ落とす（wipe→欠報防止）。
  const sessionNow = getFreeTimePushSessionId();
  const staleAfterClaim = sessionAtStart !== sessionNow;
  if (blocked) {
    console.warn(
      "[push] free-time: cancel blocked — live timer protected",
      {
        reason,
        force: Boolean(options?.force),
        sessionAtStart,
        sessionNow,
        staleAfterClaim,
        userIntentDiscard,
      }
    );
    await scheduleFreeTimeFromStore(
      staleAfterClaim
        ? `cancel-blocked-stale:${reason}`
        : `cancel-blocked:${reason}`,
      { forceRewrite: true }
    );
    await reconcileStudyPickupPushFromStore(
      staleAfterClaim
        ? `free-time-cancel-blocked-stale:${reason}`
        : `free-time-cancel-blocked:${reason}`
    );
    return;
  }

  // guard を抜けても、eager cancel 待ちの間に claim されていれば掃除を打ち切る
  if (userIntentDiscard && sessionAtStart !== getFreeTimePushSessionId()) {
    console.info("[push] free-time: abort stale ladder-discard after claim", {
      reason,
      sessionAtStart,
      sessionNow: getFreeTimePushSessionId(),
    });
    await scheduleFreeTimeFromStore(`cancel-blocked-stale:${reason}`, {
      forceRewrite: true,
    });
    await reconcileStudyPickupPushFromStore(
      `free-time-cancel-blocked-stale:${reason}`
    );
    return;
  }

  console.info("[push] free-time: cancel requested", {
    reason,
    force: Boolean(options?.force),
    sessionAtStart,
    userIntentDiscard,
  });

  freeTimeCancelReason = reason;
  try {
    // sync は desired=null でサーバ group cancel。fence 付き
    await syncFreeTimeServerPush();
  } finally {
    freeTimeCancelReason = null;
  }

  // in-flight upsert を短間隔で追撃（溜め込み防止）
  const sweepSession = getFreeTimePushSessionId();
  schedulePostCancelSweep(
    FREE_TIME_PUSH_GROUP,
    () =>
      freeTimePushEpoch === epochAtCancel &&
      freeTimeDesired == null &&
      getFreeTimePushSessionId() === sweepSession,
    `${reason}-sweep`,
    userIntentDiscard ? [0, 200, 800, 2_000] : [0, 500, 2_000]
  );

  deferredPickupLadder = null;
  const discardReason = reason ?? "";
  if (shouldWipeCrisisOnFreeTimeCancel(discardReason)) {
    await cancelAllCrisisForExtend(`ft-cancel:${discardReason}`);
  }
  if (isImmediateDiscardFreeTimeReason(discardReason)) {
    return;
  }
  await reconcileStudyPickupPushFromStore(`free-time-cancel:${reason}`);
}

export async function cancelStudyEndNotification(
  options?: { includeServer?: boolean }
): Promise<void> {
  const includeServer = options?.includeServer ?? true;
  if (!includeServer) return;
  studyEndDesired = null;
  studyEndSyncedEndsAt = null;
  studyEndSyncedAtMs = 0;
  studyEndWritingEndsAt = null;
  studyEndGen += 1;
  const gen = studyEndGen;
  await syncStudyEndServerPush();
  schedulePostCancelSweep(
    STUDY_PUSH_GROUP,
    () => studyEndGen === gen && studyEndDesired == null,
    "study-end-cancel-sweep"
  );
}

/** 延長2回目〜：開始から1分後の危機通知（+7s backup、希望状態＋リトライ） */
type CrisisExtendDesired = { fireAt: number; returnUrl: string } | null;
let crisisExtendDesired: CrisisExtendDesired = null;
/** M4: イベント世代（desire / cancel / invalidate のみ） */
let crisisExtendEventGen = 0;
/** M4: 同期試行 ID（再試行ではイベント世代を進めない） */
let crisisExtendSyncAttemptId = 0;
let crisisExtendSyncedFireAt: number | null = null;
let crisisExtendSyncedAtMs = 0;
let crisisExtendWritingFireAt: number | null = null;

/** M4: 同一 group の upsert / purge を直列化し、古い完了が新イベントを追い越さない */
let crisisExtendMutex: Promise<unknown> = Promise.resolve();

function withCrisisExtendLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = crisisExtendMutex.then(fn, fn);
  crisisExtendMutex = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function crisisExtendDedupeKeysForFireAt(fireAt: number): string[] {
  return [
    `${CRISIS_EXTEND_PUSH_GROUP}:primary:${fireAt}`,
    `${CRISIS_EXTEND_PUSH_GROUP}:primary-backup:${fireAt}`,
  ];
}

async function discardCrisisExtendKeys(fireAt: number): Promise<void> {
  try {
    await cancelServerPushDedupeKeys(
      CRISIS_EXTEND_PUSH_GROUP,
      crisisExtendDedupeKeysForFireAt(fireAt),
      "crisis-extend-stale-discard",
      { fence: false }
    );
  } catch {
    /* ignore */
  }
}

async function syncCrisisExtendServerPush(): Promise<boolean> {
  return withCrisisExtendLock(async () => {
    crisisExtendSyncAttemptId = nextCrisisExtendSyncAttemptId(
      crisisExtendSyncAttemptId
    );
    const eventGenAtStart = crisisExtendEventGen;
    const desired = crisisExtendDesired;
    const isStaleEvent = () => eventGenAtStart !== crisisExtendEventGen;

    if (!desired) {
      crisisExtendSyncedFireAt = null;
      crisisExtendSyncedAtMs = 0;
      crisisExtendWritingFireAt = null;
      try {
        await purgeServerPushGroup(
          CRISIS_EXTEND_PUSH_GROUP,
          "crisis-extend-sync-no-desired"
        );
      } catch {
        /* ignore */
      }
      return false;
    }

    if (isPushWindowFullyExpired(desired.fireAt, LADDER_STEP_BACKUP_OFFSET_MS)) {
      crisisExtendSyncedFireAt = null;
      crisisExtendSyncedAtMs = 0;
      crisisExtendWritingFireAt = null;
      try {
        await purgeServerPushGroup(
          CRISIS_EXTEND_PUSH_GROUP,
          "crisis-extend-window-expired"
        );
      } catch {
        /* ignore */
      }
      return false;
    }

    if (
      crisisExtendSyncedFireAt === desired.fireAt &&
      Date.now() - crisisExtendSyncedAtMs < SYNCED_SHORTCIRCUIT_TTL_MS &&
      !isStaleEvent()
    ) {
      return true;
    }

    if (
      !shouldApplyCrisisExtendServerOp({
        opEventGeneration: eventGenAtStart,
        currentEventGeneration: crisisExtendEventGen,
        op: "upsert",
      })
    ) {
      return false;
    }

    await activeProvider.register();
    if (activeProvider.getPermission() !== "granted") return false;
    if (isStaleEvent()) return false;

    const primary = pickCrisisExtendMessage(`crisis-extend:${desired.fireAt}`);
    try {
      const sub = await ensurePushSubscriptionWithRetry(isStaleEvent);
      if (isStaleEvent()) return false;
      if (!sub) {
        console.warn("[push] crisis-extend: PushSubscription なし");
        return false;
      }

      if (crisisExtendWritingFireAt !== desired.fireAt) {
        // Phase1: fenced set/extend/replace が同一 TX で group pending を落とす。
        // 事前 cancel は revision/intent を消費し後続 schedule を壊すため行わない。
        if (isStaleEvent()) return false;
      }
      crisisExtendWritingFireAt = desired.fireAt;

      const now = Date.now();
      const items: SchedulePushItem[] = [];
      const fires = resolveFutureOnlyStepFires(desired.fireAt, now);
      if (fires != null) {
        items.push({
          kind: "crisis_extend",
          groupKey: CRISIS_EXTEND_PUSH_GROUP,
          dedupeKey: `${CRISIS_EXTEND_PUSH_GROUP}:primary:${desired.fireAt}`,
          fireAt: fires.primary,
          title: primary.title,
          body: primary.body,
          url: desired.returnUrl,
        });
        items.push({
          kind: "crisis_extend_backup",
          groupKey: CRISIS_EXTEND_PUSH_GROUP,
          dedupeKey: `${CRISIS_EXTEND_PUSH_GROUP}:primary-backup:${desired.fireAt}`,
          fireAt: fires.backup,
          title: primary.title,
          body: primary.body,
          url: desired.returnUrl,
        });
      }

      if (items.length === 0) return false;
      if (isStaleEvent()) return false;

      // upsert 実行（通信結果不明でも完了後に世代照合する）
      // M4 Phase1: サーバ fencing（set/extend/replace + observed hash）
      const fenceOpts = {
        nextDesired: {
          fireAtMs: desired.fireAt,
          returnUrl: desired.returnUrl,
        },
      };
      let covered = false;
      try {
        const batch = await scheduleServerPushBatch(items, fenceOpts);
        covered = batch.okCount > 0;
        if (!batch.ok) {
          const okSet = new Set(batch.okDedupeKeys);
          for (const item of items) {
            if (okSet.has(item.dedupeKey)) continue;
            if (isStaleEvent()) break;
            const ok = await scheduleServerPush(item, fenceOpts);
            if (ok) covered = true;
            else console.warn(`[push] crisis-extend: ${item.kind} failed`);
          }
        }
      } catch (error) {
        console.warn("[push] crisis-extend: schedule skipped", error);
        covered = false;
      }

      // M4: 完了時点の desired / 世代で commit or discard（古い復活を防ぐ）
      const resolution = resolveCrisisExtendUpsertCompletion({
        upsertEventGeneration: eventGenAtStart,
        upsertFireAt: desired.fireAt,
        currentEventGeneration: crisisExtendEventGen,
        currentDesiredFireAt: crisisExtendDesired?.fireAt ?? null,
      });

      if (resolution.action === "commit-synced") {
        if (!covered) return false;
        const marked = markCrisisExtendSynced({
          desiredFireAt: resolution.fireAt,
          syncFireAt: resolution.fireAt,
          syncEventGeneration: eventGenAtStart,
          currentEventGeneration: crisisExtendEventGen,
        });
        if (marked.ok) {
          crisisExtendSyncedFireAt = marked.syncedFireAt;
          crisisExtendSyncedAtMs = Date.now();
        }
        return marked.ok;
      }

      if (resolution.action === "ensure-purged") {
        try {
          await purgeServerPushGroup(
            CRISIS_EXTEND_PUSH_GROUP,
            "crisis-extend-stale-ensure-purged"
          );
        } catch {
          /* ignore */
        }
        crisisExtendSyncedFireAt = null;
        crisisExtendSyncedAtMs = 0;
        return false;
      }

      if (resolution.action === "discard-stale-keys") {
        await discardCrisisExtendKeys(resolution.removeFireAt);
        // 新 desired があるならこのロック内で最新を書き直す（古い完了で消さない）
        const latest = crisisExtendDesired;
        if (
          latest &&
          latest.fireAt !== resolution.removeFireAt &&
          !isPushWindowFullyExpired(latest.fireAt, LADDER_STEP_BACKUP_OFFSET_MS)
        ) {
          // 再帰せず同じロック内で最新 upsert を続けるため writing をリセット
          crisisExtendWritingFireAt = null;
          crisisExtendSyncedFireAt = null;
          crisisExtendSyncedAtMs = 0;
          // 呼び出し元 retry / resync に任せる（ロック再入を避ける）
        }
        return false;
      }

      return false;
    } catch (error) {
      console.warn("[push] crisis-extend: schedule skipped", error);
      return false;
    }
  });
}

export async function scheduleCrisisExtendNotification(
  fireAt = Date.now() + CRISIS_EXTEND_DELAY_MS,
  returnUrl = "/session"
): Promise<boolean> {
  if (fireAt <= Date.now()) return false;
  // M4: desired は希望。イベント世代のみ進める（sync 再試行では進めない）
  const began = beginCrisisExtendDesire({
    fireAt,
    returnUrl,
    prevEventGeneration: crisisExtendEventGen,
  });
  crisisExtendDesired = {
    fireAt: began.desiredFireAt,
    returnUrl: began.desiredReturnUrl,
  };
  crisisExtendSyncedFireAt = began.syncedFireAt;
  crisisExtendSyncedAtMs = 0;
  crisisExtendWritingFireAt = null;
  crisisExtendEventGen = began.eventGeneration;
  beginFenceIntent(CRISIS_EXTEND_PUSH_GROUP);
  const ok = await retryNotificationSchedule(
    () => syncCrisisExtendServerPush(),
    () =>
      crisisExtendDesired?.fireAt !== fireAt ||
      crisisExtendDesired?.returnUrl !== returnUrl
  );
  if (!ok) {
    const fail = afterCrisisExtendScheduleFailure({
      desiredFireAt: crisisExtendDesired?.fireAt ?? null,
      desiredReturnUrl: crisisExtendDesired?.returnUrl ?? null,
      syncedFireAt: crisisExtendSyncedFireAt,
      eventGeneration: crisisExtendEventGen,
    });
    crisisExtendSyncedFireAt = fail.syncedFireAt;
    crisisExtendSyncedAtMs = 0;
  }
  return ok;
}

/** 休憩終了後、勉強に進まない場合の危機通知（希望状態＋世代で競合を吸収） */
type CrisisNoReturnDesired = {
  fireAt: number;
  returnUrl: string;
} | null;

let crisisNoReturnDesired: CrisisNoReturnDesired = null;
let crisisNoReturnGen = 0;
/** 直前に sync した fireAt。同じなら cancel せず upsert */
let crisisNoReturnSyncedFireAt: number | null = null;
/** 直前 sync で必須段が揃ったか（揃っていれば gap-fill で触らない） */
let crisisNoReturnFullySynced = false;
/** fullySynced 短絡の時刻。cancel 巻き込み後の偽同期を TTL で落とす */
let crisisNoReturnSyncedAtMs = 0;
/** H2: サーバー同期成功時の gen（古い成功で新しい desired を cover しない） */
let crisisNoReturnSyncedGen: number | null = null;
/**
 * H2: FT cover 成立後に pickup 危機 purge が未完了なら残す。
 * hooks が再実行されなくても resync で収束させる。
 */
let pendingPickupCrisisPurge: PendingPickupCrisisPurge | null = null;

/** 冷起動でも危機タイムラインを復元（primary fireAt = E+3） */
const CRISIS_NO_RETURN_ANCHOR_KEY = "astrofocus:crisis-no-return-anchor-v1";

type CrisisNoReturnAnchor = { fireAt: number; returnUrl: string };

function persistCrisisNoReturnAnchor(
  fireAt: number,
  returnUrl: string
): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const payload: CrisisNoReturnAnchor = { fireAt, returnUrl };
    sessionStorage.setItem(CRISIS_NO_RETURN_ANCHOR_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

function readCrisisNoReturnAnchor(): CrisisNoReturnAnchor | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(CRISIS_NO_RETURN_ANCHOR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CrisisNoReturnAnchor>;
    if (
      typeof parsed.fireAt !== "number" ||
      !Number.isFinite(parsed.fireAt) ||
      typeof parsed.returnUrl !== "string"
    ) {
      return null;
    }
    return { fireAt: parsed.fireAt, returnUrl: parsed.returnUrl };
  } catch {
    return null;
  }
}

function clearCrisisNoReturnAnchor(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(CRISIS_NO_RETURN_ANCHOR_KEY);
  } catch {
    /* ignore */
  }
}

/** FG タイマー／再 sync 用。primary fireAt（E+3）と returnUrl */
export function getCrisisNoReturnAnchor(): CrisisNoReturnAnchor | null {
  if (
    crisisNoReturnDesired &&
    crisisNoReturnLastFireAt(crisisNoReturnDesired.fireAt) > Date.now()
  ) {
    return {
      fireAt: crisisNoReturnDesired.fireAt,
      returnUrl: crisisNoReturnDesired.returnUrl,
    };
  }
  const stored = readCrisisNoReturnAnchor();
  if (stored && crisisNoReturnLastFireAt(stored.fireAt) > Date.now()) {
    return stored;
  }
  return null;
}

/** 休憩終了 E = primaryFireAt − 1回目オフセット（予約の T と同じ関係） */
function crisisNoReturnBaseAt(primaryFireAt: number): number {
  return primaryFireAt - CRISIS_NO_RETURN_DELAY_MS;
}

/** 2回目以降: E+6 / E+9 / E+15（予約の T+6 / +9 / +15 と同じ。+12 は送らない） */
const CRISIS_NO_RETURN_FOLLOWUP_OFFSETS_MS = buildCrisisFollowupOffsetsMs(
  CRISIS_NO_RETURN_DELAY_MS
);

function crisisNoReturnLastFireAt(primaryFireAt: number): number {
  const base = crisisNoReturnBaseAt(primaryFireAt);
  const lastFollowup =
    CRISIS_NO_RETURN_FOLLOWUP_OFFSETS_MS[
      CRISIS_NO_RETURN_FOLLOWUP_OFFSETS_MS.length - 1
    ]!;
  return base + lastFollowup;
}

/** 最終危機本命 + backup + late-join まで過ぎたら窓終了 */
function isCrisisNoReturnWindowExpired(
  primaryFireAt: number,
  now = Date.now()
): boolean {
  return isPushWindowFullyExpired(
    crisisNoReturnLastFireAt(primaryFireAt),
    LADDER_STEP_BACKUP_OFFSET_MS,
    now
  );
}

/** 自由時間「戻らない」危機がお迎え基準時刻 T と同じ帯をカバーしているか */
function freeTimeCrisisCoversPickupBase(pickupBaseAt: number): boolean {
  // H2: desired/anchor 存在だけでは cover しない。サーバー同期成功＋ gen/fireAt 一致が必須。
  const ft = crisisNoReturnDesired;
  if (!ft) return false;
  if (isCrisisNoReturnWindowExpired(ft.fireAt)) return false;
  return doesFtCrisisCoverPickupCrisis({
    desiredFireAt: ft.fireAt,
    desiredReturnUrl: ft.returnUrl,
    crisisBaseAt: crisisNoReturnBaseAt(ft.fireAt),
    fullySynced: crisisNoReturnFullySynced,
    syncedFireAt: crisisNoReturnSyncedFireAt,
    syncedGen: crisisNoReturnSyncedGen,
    currentGen: crisisNoReturnGen,
    pickupBaseAt,
    sharedWindowMs: SHARED_CRISIS_EVENT_WINDOW_MS,
  });
}

/**
 * purge 判定用 cover。pickup-complete URL は base 無しでも cover 可。
 * 共有窓は pickupBaseAt が必要。
 */
function evaluateFtCoversForPickupPurge(
  pickupBaseAt?: number | null
): boolean {
  const ft = crisisNoReturnDesired;
  if (!ft) return false;
  if (isCrisisNoReturnWindowExpired(ft.fireAt)) return false;
  if (ft.returnUrl.includes("pickup-complete")) {
    return doesFtCrisisCoverPickupCrisis({
      desiredFireAt: ft.fireAt,
      desiredReturnUrl: ft.returnUrl,
      crisisBaseAt: crisisNoReturnBaseAt(ft.fireAt),
      fullySynced: crisisNoReturnFullySynced,
      syncedFireAt: crisisNoReturnSyncedFireAt,
      syncedGen: crisisNoReturnSyncedGen,
      currentGen: crisisNoReturnGen,
      pickupBaseAt: pickupBaseAt ?? 0,
      sharedWindowMs: SHARED_CRISIS_EVENT_WINDOW_MS,
    });
  }
  if (pickupBaseAt == null || !Number.isFinite(pickupBaseAt)) return false;
  return freeTimeCrisisCoversPickupBase(pickupBaseAt);
}

/**
 * H2: FT 同期成功を確認したうえで、不要な pickup 危機を purge。
 * 失敗時は pending を残し、次回 resync / hooks で再試行する。
 */
async function ensurePickupCrisisPurgedForCurrentFtCover(
  pickupBaseAt?: number | null
): Promise<boolean> {
  const ft = crisisNoReturnDesired;
  const decision = decidePickupCrisisPurgeAttempt({
    desiredFireAt: ft?.fireAt ?? null,
    desiredReturnUrl: ft?.returnUrl ?? null,
    fullySynced: crisisNoReturnFullySynced,
    syncedFireAt: crisisNoReturnSyncedFireAt,
    syncedGen: crisisNoReturnSyncedGen,
    currentGen: crisisNoReturnGen,
    ftCoversPickup: evaluateFtCoversForPickupPurge(pickupBaseAt),
    pending: pendingPickupCrisisPurge,
  });

  if (decision.action === "skip") {
    return false;
  }
  if (decision.action === "clear-pending") {
    pendingPickupCrisisPurge = null;
    return true;
  }

  // ローカル desired を落として再 upsert を防ぐ（サーバー purge 成否とは独立）
  if (studyPickupCrisisDesired != null) {
    const lockKey = `pickup-crisis:${studyPickupCrisisDesired.fireAt}`;
    studyPickupCrisisDesired = null;
    studyPickupCrisisSyncedFireAt = null;
    studyPickupCrisisFullySynced = false;
    studyPickupCrisisSyncedAtMs = 0;
    studyPickupCrisisGen += 1;
    clearStableCrisisMessages(lockKey);
  }

  const purgeOk = await cancelStudyPickupCrisisServerGroup({ purge: true });
  pendingPickupCrisisPurge = nextPendingAfterPurgeAttempt({
    coverFireAt: decision.coverFireAt,
    coverGen: decision.coverGen,
    purgeOk,
  });
  if (!purgeOk) {
    console.warn("[push] pickup-crisis purge pending after FT cover", {
      coverFireAt: decision.coverFireAt,
      coverGen: decision.coverGen,
      reason: decision.reason,
    });
  }
  return purgeOk;
}

async function syncCrisisNoReturnServerPush(): Promise<boolean> {
  const gen = ++crisisNoReturnGen;
  const epochAtStart = crisisNoReturnCancelEpoch;
  const desired = crisisNoReturnDesired;
  // cancelAll / cancelNoReturn は gen と epoch の両方を上げる（片漏れでも stale）
  const isStale = () =>
    gen !== crisisNoReturnGen || crisisNoReturnCancelEpoch !== epochAtStart;

  if (!desired) {
    crisisNoReturnSyncedFireAt = null;
    crisisNoReturnFullySynced = false;
    crisisNoReturnSyncedAtMs = 0;
    crisisNoReturnSyncedGen = null;
    pendingPickupCrisisPurge = null;
    try {
      await cancelServerPushGroup(CRISIS_NO_RETURN_PUSH_GROUP);
    } catch {
      /* ignore */
    }
    return false;
  }
  if (isCrisisNoReturnWindowExpired(desired.fireAt)) {
    crisisNoReturnSyncedFireAt = null;
    crisisNoReturnFullySynced = false;
    crisisNoReturnSyncedAtMs = 0;
    crisisNoReturnSyncedGen = null;
    pendingPickupCrisisPurge = null;
    try {
      await cancelServerPushGroup(CRISIS_NO_RETURN_PUSH_GROUP);
    } catch {
      /* ignore */
    }
    return false;
  }

  await activeProvider.register();
  if (activeProvider.getPermission() !== "granted") return false;
  if (isStale()) {
    return false;
  }

  if (
    crisisNoReturnFullySynced &&
    crisisNoReturnSyncedFireAt === desired.fireAt &&
    Date.now() - crisisNoReturnSyncedAtMs < SYNCED_SHORTCIRCUIT_TTL_MS
  ) {
    return true;
  }

  const sub = await ensurePushSubscriptionWithRetry(isStale);
  if (isStale()) return false;

  try {
    if (!sub) {
      console.warn("[push] crisis-no-return: PushSubscription 取得失敗（3回試行）");
      return false;
    }

    if (crisisNoReturnSyncedFireAt !== desired.fireAt) {
      // fireAt 変更時は必ず incomplete に戻す（preempt 後の偽 synced 防止）
      crisisNoReturnFullySynced = false;
      crisisNoReturnSyncedGen = null;
      try {
        await cancelServerPushGroup(
          CRISIS_NO_RETURN_PUSH_GROUP,
          "crisis-no-return-orphan-before-write",
          { fence: false }
        );
      } catch {
        /* ignore */
      }
      if (isStale()) {
        crisisNoReturnSyncedFireAt = null;
        crisisNoReturnFullySynced = false;
        crisisNoReturnSyncedAtMs = 0;
        crisisNoReturnSyncedGen = null;
        return false;
      }
      // この fireAt 枠の cancel 済み印。fullySynced は成功後のみ true
      crisisNoReturnSyncedFireAt = desired.fireAt;
      crisisNoReturnSyncedAtMs = 0;
    }

    const now = Date.now();
    const baseAt = crisisNoReturnBaseAt(desired.fireAt);
    const items: SchedulePushItem[] = [];
    const requiredDedupe = new Set<string>();

    // 旧 late 行・デッド kind が残ると段あたり3通目になるので掃除
    await purgeObsoleteCrisisKinds(CRISIS_NO_RETURN_PUSH_GROUP, [
      "crisis_no_return_late",
    ]);
    if (isStale()) return false;

    // 同じ帯でもお迎え危機は消さない（FT 危機一本化で予約危機が欠報するのを防ぐ）
    if (isStale()) return false;

    // 延長推奨はラダー側（T+14s・1回）に移した。危機グループでは張らない。
    const eventKey = desired.fireAt;

    // 1回目: E+3 ステージ1（+7s backup、primary 相対）— 文言は本命/backup 同一ロック
    // late-join はラダーと同じ救済窓（2分）。30s だと先取り遅れで段ごと欠ける
    const crisisLateJoin = LADDER_CATCH_UP_JOIN_MS;
    const eventLock = `no-return:${desired.fireAt}`;
    const primaryFires = resolveLadderStepFires(desired.fireAt, now, {
      lateJoinMs: crisisLateJoin,
    });
    if (primaryFires != null) {
      requiredDedupe.add("primary");
      requiredDedupe.add("primary-backup");
      const primary = getStableCrisisStageMessage(1, eventLock);
      // backup は解決後 primary 相対 +7s（本命と同時刻にしない）
      const backupAt = primaryFires.primary + LADDER_STEP_BACKUP_OFFSET_MS;
      items.push({
        kind: "crisis_no_return",
        groupKey: CRISIS_NO_RETURN_PUSH_GROUP,
        dedupeKey: `${CRISIS_NO_RETURN_PUSH_GROUP}:primary:${eventKey}`,
        fireAt: primaryFires.primary,
        title: primary.title,
        body: primary.body,
        url: desired.returnUrl,
      });
      items.push({
        kind: "crisis_no_return_backup",
        groupKey: CRISIS_NO_RETURN_PUSH_GROUP,
        dedupeKey: `${CRISIS_NO_RETURN_PUSH_GROUP}:primary-backup:${eventKey}`,
        fireAt: backupAt,
        title: primary.title,
        body: primary.body,
        url: desired.returnUrl,
      });
    }

    // 2回目以降: E+6 / +9 / +15
    const followupKinds = [
      {
        kind: "crisis_no_return_2" as const,
        backupKind: "crisis_no_return_2_backup" as const,
        step: 1,
      },
      {
        kind: "crisis_no_return_3" as const,
        backupKind: "crisis_no_return_3_backup" as const,
        step: 2,
      },
      {
        kind: "crisis_no_return_5" as const,
        backupKind: "crisis_no_return_5_backup" as const,
        step: 3,
      },
    ];

    for (let i = 0; i < CRISIS_NO_RETURN_FOLLOWUP_OFFSETS_MS.length; i += 1) {
      const meta = followupKinds[i];
      if (!meta) continue;
      const intendedAt = baseAt + CRISIS_NO_RETURN_FOLLOWUP_OFFSETS_MS[i]!;
      const fires = resolveLadderStepFires(intendedAt, now, {
        lateJoinMs: crisisLateJoin,
      });
      if (fires == null) continue;
      requiredDedupe.add(meta.kind);
      requiredDedupe.add(meta.backupKind);
      const built = getStableCrisisStageMessage(
        crisisStepIndexToStage(meta.step),
        eventLock
      );
      const backupAt = fires.primary + LADDER_STEP_BACKUP_OFFSET_MS;
      items.push({
        kind: meta.kind,
        groupKey: CRISIS_NO_RETURN_PUSH_GROUP,
        dedupeKey: `${CRISIS_NO_RETURN_PUSH_GROUP}:${meta.kind}:${eventKey}`,
        fireAt: fires.primary,
        title: built.title,
        body: built.body,
        url: desired.returnUrl,
      });
      items.push({
        kind: meta.backupKind,
        groupKey: CRISIS_NO_RETURN_PUSH_GROUP,
        dedupeKey: `${CRISIS_NO_RETURN_PUSH_GROUP}:${meta.backupKind}:${eventKey}`,
        fireAt: backupAt,
        title: built.title,
        body: built.body,
        url: desired.returnUrl,
      });
    }

    if (isStale()) return false;
    if (items.length === 0) {
      // 空を成功扱いにすると再試行が止まる（ラダー本体と同じ）
      return false;
    }

    const batch = await scheduleServerPushBatch(items);
    if (isStale()) {
      // 旧 fireAt の upsert が残ると「延長したのに危機が来る」。
      // 新 desired があるときも、自分の dedupe だけ fence:false で消す。
      const latest = crisisNoReturnDesired;
      if (latest == null || latest.fireAt !== desired.fireAt) {
        try {
          await cancelServerPushDedupeKeys(
            CRISIS_NO_RETURN_PUSH_GROUP,
            items.map((i) => i.dedupeKey),
            latest == null
              ? "crisis-stale-after-batch"
              : "crisis-stale-after-batch-old-fireAt"
          );
        } catch {
          /* ignore */
        }
      }
      return false;
    }

    const okKeys = new Set(batch.okDedupeKeys);

    if (!batch.ok) {
      for (const item of items) {
        if (okKeys.has(item.dedupeKey)) continue;
        if (isStale()) {
          const latest = crisisNoReturnDesired;
          if (latest == null || latest.fireAt !== desired.fireAt) {
            try {
              await cancelServerPushDedupeKeys(
                CRISIS_NO_RETURN_PUSH_GROUP,
                items.map((i) => i.dedupeKey),
                "crisis-stale-mid-retry-old-fireAt"
              );
            } catch {
              /* ignore */
            }
          }
          return false;
        }
        const ok = await scheduleServerPush(item);
        if (ok) okKeys.add(item.dedupeKey);
        else console.warn(`[push] crisis-no-return: ${item.kind} failed`);
      }
    }

    if (isStale()) {
      const latest = crisisNoReturnDesired;
      if (latest == null || latest.fireAt !== desired.fireAt) {
        try {
          await cancelServerPushDedupeKeys(
            CRISIS_NO_RETURN_PUSH_GROUP,
            items.map((i) => i.dedupeKey),
            "crisis-stale-before-complete-old-fireAt"
          );
        } catch {
          /* ignore */
        }
      }
      return false;
    }

    // 本命+backup+延長推奨がすべて載って初めて先取り完了（backup 欠＝soft 欠と同視）
    let allRequiredOk = true;
    for (const item of items) {
      if (!okKeys.has(item.dedupeKey)) {
        allRequiredOk = false;
        console.warn(`[push] crisis-no-return: item not scheduled: ${item.kind}`);
      }
    }
    for (const d of requiredDedupe) {
      const item = items.find(
        (i) =>
          i.kind === d ||
          i.dedupeKey === `${CRISIS_NO_RETURN_PUSH_GROUP}:${d}:${eventKey}`
      );
      if (!item || !okKeys.has(item.dedupeKey)) {
        allRequiredOk = false;
        console.warn(`[push] crisis-no-return: required missing: ${d}`);
      }
    }

    crisisNoReturnFullySynced = allRequiredOk;
    if (allRequiredOk) {
      crisisNoReturnSyncedAtMs = Date.now();
      crisisNoReturnSyncedFireAt = desired.fireAt;
      // H2: この gen の成功だけが pickup cover に使える
      crisisNoReturnSyncedGen = gen;
    } else {
      crisisNoReturnSyncedGen = null;
    }
    return allRequiredOk;
  } catch (error) {
    console.warn("[push] crisis-no-return: schedule skipped", error);
    crisisNoReturnFullySynced = false;
    crisisNoReturnSyncedAtMs = 0;
    crisisNoReturnSyncedGen = null;
    return false;
  }
}

/**
 * 自由時間終了から危機通知を予約（E+3 / +6 / +9 / +15）。
 * 各タイミングでステージ内をランダム。延長はステージ4。
 */
export async function scheduleCrisisNoReturnNotification(
  fireAt = Date.now() + CRISIS_NO_RETURN_DELAY_MS,
  returnUrl = "/session"
): Promise<boolean> {
  if (crisisNoReturnLastFireAt(fireAt) <= Date.now()) return false;

  // 延長中 wipe モードでは新規予約しない（消した予約を戻さない）
  if (isCrisisBookingSuspended()) {
    console.info("[push] crisis-no-return: skip — wipe-active (no rebook)");
    return false;
  }

  // ライブ延長タイマー中は危機を張らない（wipe 直後の幽霊復活防止）
  try {
    const { useAppStore } = await import("@/store/useAppStore");
    const { isLiveFreeTimeTimer } = await import("@/lib/sessionSnapshot");
    if (isLiveFreeTimeTimer(useAppStore.getState())) {
      return false;
    }
  } catch {
    /* store 未準備でも上の suspended で止めている */
  }

  const epoch = crisisNoReturnCancelEpoch;
  crisisNoReturnDesired = {
    fireAt,
    returnUrl,
  };
  persistCrisisNoReturnAnchor(fireAt, returnUrl);
  if (crisisNoReturnCancelEpoch !== epoch) {
    // cancel が割り込んだ → 希望状態を残さない
    if (crisisNoReturnDesired?.fireAt === fireAt) {
      crisisNoReturnDesired = null;
      clearCrisisNoReturnAnchor();
    }
    return false;
  }
  const ok = await syncCrisisNoReturnServerPush();
  // H2: FT 同期成功後のみ pickup 危機を消す。失敗時は pending で resync 再試行
  if (ok) {
    await ensurePickupCrisisPurgedForCurrentFtCover();
  }
  return ok;
}

export async function cancelCrisisExtendNotification(): Promise<void> {
  const lockKey =
    crisisExtendDesired != null
      ? `crisis-extend:${crisisExtendDesired.fireAt}`
      : null;
  // M4: cancel はイベント世代を進め、upsert より先に desired を落とす
  const cleared = clearCrisisExtendDesire(crisisExtendEventGen);
  crisisExtendDesired = null;
  crisisExtendSyncedFireAt = cleared.syncedFireAt;
  crisisExtendSyncedAtMs = 0;
  crisisExtendWritingFireAt = null;
  crisisExtendEventGen = cleared.eventGeneration;
  beginFenceIntent(CRISIS_EXTEND_PUSH_GROUP);
  const eventGen = crisisExtendEventGen;
  if (lockKey) clearStableCrisisMessages(lockKey);
  // M4: purge も同一 mutex で直列化（遅延 upsert の後に cancel が負けない）
  await withCrisisExtendLock(async () => {
    try {
      await purgeServerPushGroup(
        CRISIS_EXTEND_PUSH_GROUP,
        "crisis-extend-cancel"
      );
    } catch {
      /* ignore */
    }
  });
  schedulePostCancelSweep(
    CRISIS_EXTEND_PUSH_GROUP,
    () =>
      crisisExtendEventGen === eventGen && crisisExtendDesired == null,
    "crisis-extend-cancel-sweep",
    [0, 500, 2_000],
    { purge: true }
  );
}

export async function cancelCrisisNoReturnNotification(): Promise<void> {
  const lockKey =
    crisisNoReturnDesired != null
      ? `no-return:${crisisNoReturnDesired.fireAt}`
      : null;
  freeTimeCrisisKey = null;
  freeTimeCrisisIncomplete = false;
  freeTimeCrisisSyncedEndsAt = null;
  crisisNoReturnSyncedFireAt = null;
  crisisNoReturnFullySynced = false;
  crisisNoReturnSyncedAtMs = 0;
  crisisNoReturnSyncedGen = null;
  pendingPickupCrisisPurge = null;
  crisisNoReturnDesired = null;
  // 進行中の onFreeTimeAwaitingContinue retry / schedule を無効化
  crisisNoReturnCancelEpoch += 1;
  const epoch = crisisNoReturnCancelEpoch;
  clearCrisisNoReturnAnchor();
  if (lockKey) clearStableCrisisMessages(lockKey);
  // M5: soft cancel（cancelled 残留）ではなく wipe と同じ物理削除
  try {
    await purgeServerPushGroup(
      CRISIS_NO_RETURN_PUSH_GROUP,
      "crisis-no-return-cancel"
    );
  } catch {
    /* ignore */
  }
  schedulePostCancelSweep(
    CRISIS_NO_RETURN_PUSH_GROUP,
    () =>
      crisisNoReturnCancelEpoch === epoch && crisisNoReturnDesired == null,
    "crisis-no-return-cancel-sweep",
    [0, 500, 2_000],
    { purge: true }
  );
  // 注: ここでお迎え危機を張り直さない。
  // スタート／勉強へ進む cancel の直後に危機が復活する原因になる。
  // お迎え側が必要なときは hooks の onStudyPickupAwaitingContinue が再 sync する。
}

/**
 * 延長中: 戻らない危機の「既存予約を消し続ける」モード。
 * 停止フラグではなく wipe 継続の印。正当な完了待ち（!live）で clear する。
 * 副次で再予約も拒否する（消した直後の upsert を戻さないため）。
 */
let crisisNoReturnWipeActive = false;
/**
 * wipe 世代。clearWipe / 新予約開始で上げる。
 * 古い in-flight wipe が新しい危機を purge で消さないためのフェンス。
 */
let crisisWipeFenceId = 0;

export function getCrisisWipeFenceId(): number {
  return crisisWipeFenceId;
}

/** 新しい完了待ち予約が古い wipe を無効化するときに呼ぶ */
export function bumpCrisisWipeFence(reason: string): number {
  crisisWipeFenceId += 1;
  console.info("[push] crisis: wipe-fence", {
    reason,
    fence: crisisWipeFenceId,
  });
  return crisisWipeFenceId;
}

/** H1: wipe-active をリロード跨ぎで復元（延長中掃除停止を防ぐ） */
const CRISIS_WIPE_ACTIVE_KEY = "astrofocus:crisis-wipe-active-v1";

function persistCrisisWipeActive(active: boolean): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    if (active) sessionStorage.setItem(CRISIS_WIPE_ACTIVE_KEY, "1");
    else sessionStorage.removeItem(CRISIS_WIPE_ACTIVE_KEY);
  } catch {
    /* ignore */
  }
}

function hydrateCrisisWipeActiveFromStorage(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    if (sessionStorage.getItem(CRISIS_WIPE_ACTIVE_KEY) === "1") {
      crisisNoReturnWipeActive = true;
    }
  } catch {
    /* ignore */
  }
}

hydrateCrisisWipeActiveFromStorage();

/**
 * 危機のローカル希望状態を同期 invalidate（サーバ cancel は別途）。
 * 延長 kick と並列でも、先にこれを呼べば幽霊再予約の土台を潰せる。
 */
export function invalidateCrisisLocalStateForExtend(reason = "extend"): void {
  console.info("[push] crisis: invalidate-local", { reason });
  freeTimeCrisisKey = null;
  freeTimeCrisisIncomplete = false;
  freeTimeCrisisSyncedEndsAt = null;
  crisisNoReturnDesired = null;
  crisisNoReturnSyncedFireAt = null;
  crisisNoReturnFullySynced = false;
  crisisNoReturnSyncedAtMs = 0;
  crisisNoReturnSyncedGen = null;
  pendingPickupCrisisPurge = null;
  // gen も上げないと、in-flight sync が cancel 後に再 upsert する
  crisisNoReturnGen += 1;
  crisisNoReturnCancelEpoch += 1;
  clearCrisisNoReturnAnchor();
  crisisExtendDesired = null;
  crisisExtendSyncedFireAt = null;
  crisisExtendSyncedAtMs = 0;
  crisisExtendWritingFireAt = null;
  crisisExtendEventGen += 1;
  // H5: お迎え危機 desired も同期 invalidate（wipe 完了前の再 upsert 防止）
  studyPickupCrisisDesired = null;
  studyPickupCrisisSyncedFireAt = null;
  studyPickupCrisisFullySynced = false;
  studyPickupCrisisSyncedAtMs = 0;
  studyPickupCrisisGen += 1;
  crisisNoReturnWipeActive = true;
  persistCrisisWipeActive(true);
  // 新 wipe 世代（延長開始）。進行中の旧 wipe は fence 不一致で abort
  bumpCrisisWipeFence(`invalidate:${reason}`);
}

export function isCrisisNoReturnWipeActive(): boolean {
  return crisisNoReturnWipeActive;
}

/** @deprecated 名前互換 — isCrisisNoReturnWipeActive を使う */
export function isCrisisNoReturnBookingSuspended(): boolean {
  return isCrisisNoReturnWipeActive();
}

/** M2: wipe burst の in-flight timer。clear で必ず止める */
let crisisWipeBurstTimerIds: number[] = [];
let crisisWipeBurstFence = -1;

function clearCrisisWipeBurstTimers(): void {
  if (typeof window !== "undefined") {
    for (const id of crisisWipeBurstTimerIds) {
      window.clearTimeout(id);
    }
  }
  crisisWipeBurstTimerIds = [];
  crisisWipeBurstFence = -1;
}

export function clearCrisisNoReturnWipeActive(reason: string): void {
  if (!crisisNoReturnWipeActive && crisisWipeBurstTimerIds.length === 0) return;
  console.info("[push] crisis: clear-wipe-active", { reason });
  // 進行中 wipe の purge を無効化（新予約を巻き込まない）
  bumpCrisisWipeFence(`clear:${reason}`);
  crisisNoReturnWipeActive = false;
  persistCrisisWipeActive(false);
  // M2: clear 後も burst timer が生き残って再 purge しない
  clearCrisisWipeBurstTimers();
}

/** @deprecated 名前互換 — clearCrisisNoReturnWipeActive を使う */
export function clearCrisisNoReturnBookingSuspension(reason: string): void {
  clearCrisisNoReturnWipeActive(reason);
}

function isCrisisBookingSuspended(): boolean {
  return isCrisisNoReturnWipeActive();
}

/**
 * 戻らない危機のサーバ予約を物理削除（crisis_extend は触らない）。
 * cancelled 行も消して積み上げない。延長ライブ中の残留 upsert 掃除用。
 *
 * C6: fence で世代管理。wipe 解除／新予約後は purge しない。
 * purge 中に新予約が勝った場合は desired を再 sync して復元する。
 */
export async function wipeCrisisNoReturnReservations(
  reason: string
): Promise<void> {
  if (!isCrisisNoReturnWipeActive()) return;
  const fenceAtStart = crisisWipeFenceId;

  const decision = (purgeCompleted: boolean) =>
    decideCrisisWipeContinuation({
      wipeActive: isCrisisNoReturnWipeActive(),
      fenceAtStart,
      fenceNow: crisisWipeFenceId,
      purgeCompleted,
      hasDesiredBooking: crisisNoReturnDesired != null,
    });

  if (decision(false) !== "continue") return;

  // 延長 wipe 中のみローカル希望を潰す（完了待ち新予約の desired は触らない）
  freeTimeCrisisKey = null;
  crisisNoReturnDesired = null;
  crisisNoReturnSyncedFireAt = null;
  crisisNoReturnFullySynced = false;
  crisisNoReturnSyncedAtMs = 0;
  crisisNoReturnSyncedGen = null;
  crisisNoReturnGen += 1;
  crisisNoReturnCancelEpoch += 1;
  clearCrisisNoReturnAnchor();

  if (decision(false) !== "continue") {
    // clearWipe が割込んだ — ローカルを潰したあとなら anchor は awaiting が立て直す
    return;
  }

  try {
    await purgeServerPushGroup(
      CRISIS_NO_RETURN_PUSH_GROUP,
      `crisis-wipe:${reason}`
    );
  } catch {
    /* ignore */
  }

  const afterPurge = decision(true);
  if (afterPurge === "resync-after-purge") {
    console.info("[push] crisis: wipe lost race — resync new desired", {
      reason,
      fenceAtStart,
      fenceNow: crisisWipeFenceId,
    });
    try {
      await syncCrisisNoReturnServerPush();
    } catch {
      /* ignore */
    }
    return;
  }
  if (afterPurge !== "continue") return;

  try {
    // お迎え危機も延長中は不要 → 予約行を削除
    await cancelStudyPickupCrisisNotification({ purge: true });
  } catch {
    /* ignore */
  }
}

/** @deprecated 名前互換 — wipeCrisisNoReturnReservations を使う */
export async function reinforceCrisisNoReturnCancelWhileSuspended(
  reason: string
): Promise<void> {
  return wipeCrisisNoReturnReservations(reason);
}

/**
 * 延長直後の密な予約削除バースト（in-flight upsert 対策）。
 * M2: 旧 timer を捨て、fence 世代が変わったら発火しない。
 */
export function scheduleCrisisNoReturnWipeBurst(reason: string): void {
  if (typeof window === "undefined") return;
  if (!isCrisisNoReturnWipeActive()) return;
  clearCrisisWipeBurstTimers();
  const fence = crisisWipeFenceId;
  crisisWipeBurstFence = fence;
  // 物理削除前提なので回数は少なめ（in-flight upsert 掃除だけ）
  const delays = [0, 500, 2_000, 8_000, 20_000];
  for (const delay of delays) {
    const id = window.setTimeout(() => {
      if (crisisWipeBurstFence !== fence) return;
      if (!isCrisisNoReturnWipeActive()) return;
      if (crisisWipeFenceId !== fence) return;
      void wipeCrisisNoReturnReservations(`${reason}:burst-${delay}`);
    }, delay);
    crisisWipeBurstTimerIds.push(id);
  }
}

/**
 * 戻らない危機・延長危機・お迎え危機をまとめて消す。
 * ホーム／勉強開始／延長開始など「危機が不要になった瞬間」で必ず await する。
 */
export async function cancelAllCrisisForExtend(
  reason = "extend"
): Promise<void> {
  console.info("[push] crisis: cancel-all", { reason });
  invalidateCrisisLocalStateForExtend(reason);
  const retainWipe = shouldRetainWipeAfterCancelAll(reason);
  // M3: invalidate 直後から burst（0ms wipe）を始め、async purge 隙間のサーバ残留を先に叩く
  if (retainWipe) {
    scheduleCrisisNoReturnWipeBurst(reason);
  }
  const noReturnEpoch = crisisNoReturnCancelEpoch;
  const extendEventGen = crisisExtendEventGen;

  const purgeNoReturn = async (label: string) => {
    try {
      await purgeServerPushGroup(CRISIS_NO_RETURN_PUSH_GROUP, label);
    } catch {
      /* ignore */
    }
  };
  const purgeExtend = async (label: string) => {
    // M4: extend purge を upsert と直列化（遅延 upsert によるキャンセル復活を防ぐ）
    await withCrisisExtendLock(async () => {
      try {
        await purgeServerPushGroup(CRISIS_EXTEND_PUSH_GROUP, label);
      } catch {
        /* ignore */
      }
    });
  };

  // 物理削除（cancelled 積み上げなし）+ 短間隔リトライ
  await Promise.all([
    purgeNoReturn(`crisis-all:${reason}`),
    purgeExtend(`crisis-all:${reason}`),
    cancelStudyPickupCrisisNotification({ purge: true }),
  ]);
  await Promise.all([
    purgeNoReturn(`crisis-all-retry:${reason}`),
    purgeExtend(`crisis-all-retry:${reason}`),
  ]);

  schedulePostCancelSweep(
    CRISIS_NO_RETURN_PUSH_GROUP,
    () =>
      crisisNoReturnCancelEpoch === noReturnEpoch &&
      crisisNoReturnDesired == null,
    `crisis-all-no-return-${reason}-sweep`,
    [0, 500, 2_000, 8_000, 20_000],
    { purge: true }
  );
  schedulePostCancelSweep(
    CRISIS_EXTEND_PUSH_GROUP,
    () =>
      crisisExtendEventGen === extendEventGen && crisisExtendDesired == null,
    `crisis-all-extend-${reason}-sweep`,
    [0, 500, 2_000, 8_000],
    { purge: true }
  );

  // M1: ホーム／勉強開始は wipe sticky を残さない（再予約拒否・burst 残留を防ぐ）
  if (!retainWipe) {
    clearCrisisNoReturnWipeActive(`cancel-all-done:${reason}`);
  }
}

/**
 * 休憩完了待ちに入ったとき：危機は張らない。延長推奨だけ T+14s に1回強制。
 */
export function onFreeTimeAwaitingContinue(
  returnUrl = "/session",
  options?: { endsAt?: number }
): Promise<boolean> {
  return (async () => {
    let endsAtHint = options?.endsAt ?? null;
    let variant: "free-time" | "pickup" = "free-time";
    try {
      const { useAppStore } = await import("@/store/useAppStore");
      const { isLiveFreeTimeTimer } = await import("@/lib/sessionSnapshot");
      const s = useAppStore.getState();
      // ライブ延長中は触らない（延長開始側の wipe に任せる）
      if (isLiveFreeTimeTimer(s)) {
        return false;
      }
      if (endsAtHint == null && s.timerEndsAt != null) {
        endsAtHint = s.timerEndsAt;
      }
      if (s.studyPickupAwaitingContinue) variant = "pickup";
    } catch {
      /* store 未準備でも掃除は試みる */
    }

    crisisNoReturnDesired = null;
    freeTimeCrisisKey = null;
    clearCrisisNoReturnAnchor();
    clearCrisisNoReturnWipeActive("awaiting-continue-no-crisis");

    try {
      await cancelAllCrisisForExtend("awaiting-continue-no-crisis");
    } catch (error) {
      console.warn("[push] awaiting-continue: crisis wipe failed", error);
    }

    if (endsAtHint != null && Number.isFinite(endsAtHint)) {
      await forceScheduleExtendRecommend({
        eventAt: endsAtHint,
        returnUrl,
        variant,
      });
    }

    console.info(
      "[push] awaiting-continue: crisis skipped; extend-recommend T+14s forced"
    );
    return true;
  })();
}

/**
 * 画面復帰時などに、希望状態の Push を再同期（購読切れ・部分失敗の自己修復）。
 */
/**
 * 冷起動・復帰時: ストアに根拠が無いサーバー Push を掃く。
 * desired モジュール変数はリロードで消えるが scheduled_pushes は残るため、
 * 「設定していないのに鳴る」の主因になる。
 */
async function reconcileOrphanServerPushesFromStore(): Promise<void> {
  try {
    const { useAppStore } = await import("@/store/useAppStore");
    const { isLiveFreeTimeTimer } = await import("@/lib/sessionSnapshot");

    const s = useAppStore.getState();
    const liveFt = isLiveFreeTimeTimer(s);
    const awaitingFt = !!s.freeTimeAwaitingContinue;
    const awaitingPickup = !!s.studyPickupAwaitingContinue;
    const endsAt = s.timerEndsAt;
    const inFtDeliveryWindow =
      endsAt != null &&
      !isPushWindowFullyExpired(endsAt, EVENT_END_BACKUP_MS);

    // H1: ライブ延長中は危機が orphan。wipe-active 復元後も掃除を継続する。
    // お迎え延長中は awaitingPickup=true でも wipe を止めない（残留危機の掃除）。
    if (
      liveFt &&
      !awaitingFt &&
      (isCrisisNoReturnWipeActive() || !awaitingPickup)
    ) {
      if (!isCrisisNoReturnWipeActive()) {
        // リロードで wipe 印が落ちていてもライブ延長なら再 activate
        crisisNoReturnWipeActive = true;
        persistCrisisWipeActive(true);
        bumpCrisisWipeFence("orphan-live-ft-rehydrate");
      }
      try {
        await wipeCrisisNoReturnReservations("orphan-live-ft-crisis");
      } catch {
        /* ignore */
      }
    }

    // ライブ／完了待ち／配信窓のいずれでもないのに FT desired も無い → orphan
    if (
      !liveFt &&
      !awaitingFt &&
      !inFtDeliveryWindow &&
      freeTimeDesired == null
    ) {
      await cancelFreeTimeNotifications({
        includeServer: true,
        reason: "orphan-reconcile-no-live-ft",
      });
      if (!awaitingPickup) {
        await cancelCrisisNoReturnNotification();
        await cancelCrisisExtendNotification();
      }
    }

    const pickup = s.studyPickup;

    // 予約オブジェクト自体が無い → お迎え系を全て掃く（desired 消失後のサーバー残留含む）
    // hydrate / クラウド合流の一瞬 null で未来予約を殺さない（M14: sync hook と同じ猶予）
    if (!pickup && !awaitingPickup) {
      await new Promise((r) => setTimeout(r, STUDY_PICKUP_HYDRATE_GRACE_MS));
      try {
        const { useAppStore } = await import("@/store/useAppStore");
        const again = useAppStore.getState();
        if (
          again.studyPickup != null ||
          again.studyPickupAwaitingContinue
        ) {
          await reconcileStudyPickupPushFromStore("orphan-reappeared");
          return;
        }
      } catch {
        /* fall through */
      }
      await cancelStudyPickupNotification({ reason: "orphan-no-booking" });
      return;
    }

    // 未来でも完了待ちでも、ストア真実源で一本化
    await reconcileStudyPickupPushFromStore("orphan-reconcile");
  } catch (error) {
    console.warn("[push] orphan reconcile failed", error);
  }
}

export async function resyncDesiredPushNotifications(): Promise<void> {
  try {
    await ensurePushSubscriptionWithRetry();
  } catch {
    /* ignore */
  }
  // M7: wipe 中ライブ延長のサーバ残留危機を、orphan 条件に依存せず先に掃く
  if (isCrisisNoReturnWipeActive()) {
    try {
      await wipeCrisisNoReturnReservations("resync-wipe-active");
    } catch {
      /* ignore */
    }
  }
  // 先に orphan を掃いてから desired を書き直す（詰まって鳴るのを防ぐ）
  await reconcileOrphanServerPushesFromStore();
  // 並列 void は ++gen 自己中断の元。直列で書く
  if (freeTimeDesired) {
    await syncFreeTimeServerPush({ forceRewrite: true });
  } else {
    // リロードで module desired が消えても、ライブ休憩ならストアからラダーを立て直す
    try {
      const { useAppStore } = await import("@/store/useAppStore");
      const { isLiveFreeTimeTimer } = await import("@/lib/sessionSnapshot");
      const { isV4FreeTimeRewardBlock } = await import(
        "@/lib/notifications/isV4FreeTimeReward"
      );
      const s = useAppStore.getState();
      const endsAt = s.timerEndsAt;
      if (
        isLiveFreeTimeTimer(s) &&
        !s.freeTimeAwaitingContinue &&
        endsAt != null &&
        Number.isFinite(endsAt) &&
        endsAt > Date.now() &&
        isV4FreeTimeRewardBlock(s)
      ) {
        const returnUrl =
          s.restFirstSpecialFreeTimeOnly || s.restFirstExtensionActive
            ? "/break?resume=1"
            : s.isStudying
              ? "/session?resume=1"
              : "/break?resume=1";
        const durationMs =
          s.currentBlock?.durationMinutes != null &&
          Number.isFinite(s.currentBlock.durationMinutes)
            ? s.currentBlock.durationMinutes * 60_000
            : null;
        await scheduleFreeTimeNotifications(endsAt, returnUrl, {
          durationMs,
          forceRewrite: true,
        });
      }
    } catch (error) {
      console.warn("[push] free-time: resync from store failed", error);
    }
  }
  if (studyEndDesired) {
    await syncStudyEndServerPush();
  }
  // お迎えはストア真実源の単一 reconcile のみ（二重 sync で cancel レースを作らない）
  await reconcileStudyPickupPushFromStore("resync-desired");

  // 完了待ちでは危機を立て直さない（方針転換）。残留だけ消す。
  // ライブ延長中は延長開始側 wipe に任せる。
  try {
    const { useAppStore } = await import("@/store/useAppStore");
    const { isLiveFreeTimeTimer } = await import("@/lib/sessionSnapshot");
    const s = useAppStore.getState();
    const liveFt = isLiveFreeTimeTimer(s);
    if (
      !liveFt &&
      (s.freeTimeAwaitingContinue || s.studyPickupAwaitingContinue)
    ) {
      await onFreeTimeAwaitingContinue(
        s.studyPickupAwaitingContinue
          ? "/pickup-complete"
          : s.freeTimeContinueMode === "resume-study"
            ? "/session?resume=1"
            : "/break?resume=1",
        s.timerEndsAt != null ? { endsAt: s.timerEndsAt } : undefined
      );
    } else if (!liveFt && crisisNoReturnDesired) {
      await syncCrisisNoReturnServerPush();
    }
  } catch {
    if (crisisNoReturnDesired) {
      await syncCrisisNoReturnServerPush();
    }
  }

  // M4: 未同期 desired のみサーバ再試行（desired を消さない／イベント世代は進めない）
  if (
    shouldRetryCrisisExtendServerSync({
      desiredFireAt: crisisExtendDesired?.fireAt ?? null,
      desiredReturnUrl: crisisExtendDesired?.returnUrl ?? null,
      syncedFireAt: crisisExtendSyncedFireAt,
      eventGeneration: crisisExtendEventGen,
    })
  ) {
    await syncCrisisExtendServerPush();
  }

  // H2: FT cover 後の pickup purge 失敗を hooks 非依存で再試行
  try {
    let pickupBase: number | null = studyPickupCrisisDesired?.fireAt ?? null;
    if (pickupBase == null) {
      const { useAppStore } = await import("@/store/useAppStore");
      const pickup = useAppStore.getState().studyPickup;
      if (pickup) {
        pickupBase = reservationFireAtMs(pickup);
      }
    }
    await ensurePickupCrisisPurgedForCurrentFtCover(pickupBase);
  } catch {
    /* ignore */
  }
}

/** 「この後やる勉強の予定」更新時に、未送信の戻らない危機の本文を差し替える */
export function refreshCrisisNoReturnMessage(): void {
  const desired = crisisNoReturnDesired;
  if (!desired) return;
  if (crisisNoReturnLastFireAt(desired.fireAt) <= Date.now()) return;
  void scheduleCrisisNoReturnNotification(desired.fireAt, desired.returnUrl);
}

/** 「この後やる勉強の予定」更新時に、未送信の自由時間通知の本文を差し替える */
export function refreshFreeTimePushMessages(): void {
  if (!freeTimeDesired) return;
  if (isPushWindowFullyExpired(freeTimeDesired.endsAt, EVENT_END_BACKUP_MS)) {
    return;
  }
  void syncFreeTimeServerPush();
}

const STUDY_PICKUP_END_NOTICE_GRACE_MS = 90_000;

const STUDY_PICKUP_CRISIS_FOLLOWUP_OFFSETS_MS = buildCrisisFollowupOffsetsMs(
  STUDY_PICKUP_CRISIS_FIRST_OFFSET_MS
);

const STUDY_PICKUP_CRISIS_STEPS: {
  kind:
    | "study_pickup_crisis_1"
    | "study_pickup_crisis_2"
    | "study_pickup_crisis_3"
    | "study_pickup_crisis_5";
  backupKind:
    | "study_pickup_crisis_1_backup"
    | "study_pickup_crisis_2_backup"
    | "study_pickup_crisis_3_backup"
    | "study_pickup_crisis_5_backup";
  offsetMs: number;
  /** 0:+3 stage1 / 1:+6 stage2 / 2:+9 mid / 3:+15 stage3 */
  stepIndex: number;
}[] = [
  {
    kind: "study_pickup_crisis_1",
    backupKind: "study_pickup_crisis_1_backup",
    offsetMs: STUDY_PICKUP_CRISIS_FIRST_OFFSET_MS,
    stepIndex: 0,
  },
  {
    kind: "study_pickup_crisis_2",
    backupKind: "study_pickup_crisis_2_backup",
    offsetMs: STUDY_PICKUP_CRISIS_FOLLOWUP_OFFSETS_MS[0]!,
    stepIndex: 1,
  },
  {
    kind: "study_pickup_crisis_3",
    backupKind: "study_pickup_crisis_3_backup",
    offsetMs: STUDY_PICKUP_CRISIS_FOLLOWUP_OFFSETS_MS[1]!,
    stepIndex: 2,
  },
  {
    kind: "study_pickup_crisis_5",
    backupKind: "study_pickup_crisis_5_backup",
    offsetMs: STUDY_PICKUP_CRISIS_FOLLOWUP_OFFSETS_MS[2]!,
    stepIndex: 3,
  },
];

function clearStudyPickupLadderGraceTimer(): void {
  if (studyPickupLadderGraceTimer == null) return;
  clearTimeout(studyPickupLadderGraceTimer);
  studyPickupLadderGraceTimer = null;
}

async function cancelStudyPickupLadderServerGroup(
  options?: { fence?: boolean }
): Promise<void> {
  try {
    await cancelServerPushGroup(
      STUDY_PICKUP_PUSH_GROUP,
      options?.fence === false ? "pickup-ladder-rewrite" : "unspecified",
      { fence: options?.fence }
    );
  } catch {
    /* ignore */
  }
}

async function cancelStudyPickupCrisisServerGroup(
  options?: { fence?: boolean; purge?: boolean }
): Promise<boolean> {
  try {
    return await cancelServerPushGroup(
      STUDY_PICKUP_CRISIS_PUSH_GROUP,
      options?.purge
        ? "pickup-crisis-purge"
        : options?.fence === false
          ? "pickup-crisis-rewrite"
          : "unspecified",
      { fence: options?.fence, purge: options?.purge }
    );
  } catch {
    return false;
  }
}

async function ensurePickupPushSubscription(
  gen: number,
  currentGen: () => number
): Promise<PushSubscription | null> {
  return ensurePushSubscriptionWithRetry(() => gen !== currentGen());
}

async function syncStudyPickupLadderServerPush(): Promise<boolean> {
  return withPickupPushLock(() => syncStudyPickupLadderServerPushUnlocked());
}

async function syncStudyPickupLadderServerPushUnlocked(): Promise<boolean> {
  const gen = ++studyPickupLadderGen;
  const desired = studyPickupLadderDesired;
  const isStale = () => gen !== studyPickupLadderGen;

  if (!desired) {
    studyPickupLadderSyncedFireAt = null;
    studyPickupSoftIncomplete = false;
    studyPickupLadderWritingFireAt = null;
    clearStudyPickupLadderCatchUpAnchor();
    await cancelStudyPickupLadderServerGroup();
    return false;
  }

  // T 直後でも start backup が生きている間はグループを消さない
  if (
    isPushWindowFullyExpired(desired.fireAt, STUDY_PICKUP_START_BACKUP_MS)
  ) {
    studyPickupLadderSyncedFireAt = null;
    studyPickupSoftIncomplete = false;
    studyPickupLadderWritingFireAt = null;
    clearStudyPickupLadderCatchUpAnchor();
    await cancelStudyPickupLadderServerGroup();
    return false;
  }

  await activeProvider.register();
  if (activeProvider.getPermission() !== "granted") return false;
  if (isStale()) return false;

  // 必須スロット完了済みの同一 fireAt は再 upsert しない（soft 欠では壊さない）
  if (studyPickupLadderSyncedFireAt === desired.fireAt) {
    return true;
  }

  const now = Date.now();
  // 短ラダーは「初回主張時の lead」で固定（残り lead で再判定すると 1分半を消して欠報する）
  const shortLadder = shouldUseShortFreeTimeLadder(desired.leadAtScheduleMs);
  const msg5 = getStudyPickup5minMessage({ shortFreeTime: shortLadder });
  const msg3 = getStudyPickup3minMessage();
  const msg1 = getStudyPickup1minMessage();
  const msg30 = getStudyPickup30sMessage();
  const msgNow = getStudyPickupMessage();

  try {
    // cancel より先に購読確保（リトライ中の空窓で段を逃さない）
    const pickupSub = await ensurePickupPushSubscription(
      gen,
      () => studyPickupLadderGen
    );
    if (isStale()) return false;
    if (!pickupSub) {
      console.warn("[push] study-pickup: PushSubscription 取得失敗（3回試行）");
      return false;
    }

    // fireAt が変わったときだけ掃除。
    // writing/synced が null（リロード・BFCache 復帰）のときにグループ cancel すると、
    // すでに予約済みの 1分半以降まで消えて欠報する。
    if (
      (studyPickupLadderWritingFireAt != null &&
        studyPickupLadderWritingFireAt !== desired.fireAt) ||
      (studyPickupLadderSyncedFireAt != null &&
        studyPickupLadderSyncedFireAt !== desired.fireAt)
    ) {
      await cancelStudyPickupLadderServerGroup({ fence: false });
      if (isStale()) return false;
    }
    studyPickupLadderWritingFireAt = desired.fireAt;

    // 初回から短ラダーのときだけ旧 1分枠を掃除（長 lead→残り短縮での drop は禁止）
    if (shortLadder) {
      await cancelServerPushKinds(
        STUDY_PICKUP_PUSH_GROUP,
        [
          "study_pickup_1min",
          "study_pickup_1min_backup",
          "study_pickup_1min_soft",
        ],
        "pickup-short-ladder-drop-1min",
        { fence: false }
      );
      if (isStale()) return false;
    }

    const items: SchedulePushItem[] = [];
    const eventKey = desired.fireAt;
    const backup5 = getStudyPickup5minBackupMessage();
    const soft3 = getStudyPickup3minSoftMessage();
    const soft1 = getStudyPickup1minSoftMessage();
    const softStart = getStudyPickupStartSoftMessage();

    const pickupAlreadySynced =
      studyPickupLadderSyncedFireAt === desired.fireAt;
    const pickupMeta: Record<
      StudyStartLadderSlot,
      {
        kind: string;
        backupKind: string;
        softKind?: string;
        softBackupKind?: string;
        title: string;
        body: string;
        backupTitle?: string;
        backupBody?: string;
        softTitle?: string;
        softBody?: string;
      }
    > = {
      "5min": {
        kind: "study_pickup_5min",
        backupKind: "study_pickup_5min_backup",
        title: msg5.title,
        body: msg5.body,
        backupTitle: backup5.title,
        backupBody: backup5.body,
      },
      "3min": {
        kind: "study_pickup_3min",
        backupKind: "study_pickup_3min_backup",
        softKind: "study_pickup_3min_soft",
        title: msg3.title,
        body: msg3.body,
        softTitle: soft3.title,
        softBody: soft3.body,
      },
      "1min": {
        kind: "study_pickup_1min",
        backupKind: "study_pickup_1min_backup",
        softKind: "study_pickup_1min_soft",
        title: msg1.title,
        body: msg1.body,
        softTitle: soft1.title,
        softBody: soft1.body,
      },
      "30s": {
        kind: "study_pickup_30s",
        backupKind: "study_pickup_30s_backup",
        title: msg30.title,
        body: msg30.body,
      },
      start: {
        kind: "study_pickup",
        backupKind: "study_pickup_backup",
        softKind: "study_pickup_soft",
        softBackupKind: "study_pickup_soft_backup",
        title: msgNow.title,
        body: msgNow.body,
        softTitle: softStart.title,
        softBody: softStart.body,
      },
    };

    const planned = listSchedulableStudyStartLadderFires(desired.fireAt, {
      shortFreeTime: shortLadder,
      now,
      catchUpAt: resolveStudyPickupLadderCatchUpAt(desired.fireAt),
    });

    for (const row of planned) {
      if (pickupAlreadySynced && row.intendedAt <= now) {
        continue;
      }
      const meta = pickupMeta[row.slot];
      const { fires, def } = row;
      items.push({
        kind: meta.kind,
        groupKey: STUDY_PICKUP_PUSH_GROUP,
        dedupeKey: `${STUDY_PICKUP_PUSH_GROUP}:${meta.kind}:${eventKey}`,
        fireAt: fires.primary,
        title: meta.title,
        body: meta.body,
        url: desired.returnUrl,
      });
      if (def.withBackup) {
        items.push({
          kind: meta.backupKind,
          groupKey: STUDY_PICKUP_PUSH_GROUP,
          dedupeKey: `${STUDY_PICKUP_PUSH_GROUP}:${meta.backupKind}:${eventKey}`,
          fireAt: fires.backup,
          title: meta.backupTitle ?? meta.title,
          body: meta.backupBody ?? meta.body,
          url: desired.returnUrl,
        });
      }
      // soft は plan が付けたときだけ（次定時保護で null なら省略）
      if (
        def.withSoft &&
        fires.soft != null &&
        meta.softKind &&
        meta.softTitle &&
        meta.softBody
      ) {
        items.push({
          kind: meta.softKind,
          groupKey: STUDY_PICKUP_PUSH_GROUP,
          dedupeKey: `${STUDY_PICKUP_PUSH_GROUP}:${meta.softKind}:${eventKey}`,
          fireAt: fires.soft,
          title: meta.softTitle,
          body: meta.softBody,
          url: desired.returnUrl,
        });
        if (
          def.withSoftBackup &&
          meta.softBackupKind &&
          fires.softBackup != null
        ) {
          items.push({
            kind: meta.softBackupKind,
            groupKey: STUDY_PICKUP_PUSH_GROUP,
            dedupeKey: `${STUDY_PICKUP_PUSH_GROUP}:${meta.softBackupKind}:${eventKey}`,
            fireAt: fires.softBackup,
            title: meta.softTitle,
            body: meta.softBody,
            url: desired.returnUrl,
          });
        }
      }
    }

    if (isStale()) return false;

    // 延長推奨はラダー成否と独立して T+14s に1回だけ強制予約
    await forceScheduleExtendRecommend({
      eventAt: desired.fireAt,
      returnUrl: desired.returnUrl,
      variant: "pickup",
    });
    if (isStale()) return false;

    if (items.length === 0) {
      // 空を成功扱いにすると再試行が止まる
      return false;
    }

    const batch = await scheduleServerPushBatch(items);
    if (isStale()) {
      // desired 消失（明示 cancel）のときだけ掃除。
      // 別 fireAt／同 fireAt の新 sync が生きているときに fence cancel すると
      // 新 upsert を discard し、3分枠以降が欠報する。
      if (studyPickupLadderDesired == null) {
        await cancelStudyPickupLadderServerGroup();
      }
      return false;
    }

    // 充足は covered（同一イベント sent の other-fire 含む）。書き込み ok とは分離。
    const coveredSet = new Set(batch.coveredDedupeKeys);

    if (!batch.ok) {
      for (const item of items) {
        if (coveredSet.has(item.dedupeKey)) continue;
        if (isStale()) return false;
        const ok = await scheduleServerPush(item);
        if (ok) {
          coveredSet.add(item.dedupeKey);
        } else {
          console.warn(`[push] study-pickup: ${item.kind} failed`);
        }
      }
    }

    // 必須（本命/backup）と任意（soft）を分離。soft 欠だけで失敗にしない
    const coveredKeys = [...coveredSet];
    const required = areRequiredLadderSlotsCovered(items, coveredKeys);
    studyPickupSoftIncomplete = areSoftLadderSlotsIncomplete(items, coveredKeys);
    if (!required.ok) {
      console.warn(
        "[push] study-pickup: required ladder slots incomplete — will retry",
        {
          fireAt: desired.fireAt,
          missing: required.missing.slice(0, 12),
          softIncomplete: studyPickupSoftIncomplete,
        }
      );
    } else {
      studyPickupLadderSyncedFireAt = desired.fireAt;
      if (studyPickupSoftIncomplete) {
        console.warn(
          "[push] study-pickup: soft slots incomplete (required ready)",
          { fireAt: desired.fireAt }
        );
      }
    }
    // 部分失敗時は writingFireAt を残し、次回 cancel なしで再 upsert
    return required.ok;
  } catch (error) {
    console.warn("[push] study-pickup: ladder schedule skipped", error);
    return false;
  }
}

async function syncStudyPickupCrisisServerPush(): Promise<boolean> {
  return withPickupPushLock(() => syncStudyPickupCrisisServerPushUnlocked());
}

async function syncStudyPickupCrisisServerPushUnlocked(): Promise<boolean> {
  const gen = ++studyPickupCrisisGen;
  const desired = studyPickupCrisisDesired;
  const isStale = () => gen !== studyPickupCrisisGen;

  if (!desired) {
    studyPickupCrisisSyncedFireAt = null;
    studyPickupCrisisFullySynced = false;
    studyPickupCrisisSyncedAtMs = 0;
    await cancelStudyPickupCrisisServerGroup();
    return false;
  }

  const now = Date.now();
  const recommendAt =
    desired.fireAt + STUDY_PICKUP_EXTEND_RECOMMEND_OFFSET_MS;
  const lastCrisisOffset =
    STUDY_PICKUP_CRISIS_STEPS[STUDY_PICKUP_CRISIS_STEPS.length - 1]!.offsetMs;
  const crisisWindowOpen = !isPushWindowFullyExpired(
    desired.fireAt + lastCrisisOffset,
    LADDER_STEP_BACKUP_OFFSET_MS,
    now
  );
  if (!crisisWindowOpen && recommendAt <= now) {
    studyPickupCrisisSyncedFireAt = null;
    studyPickupCrisisFullySynced = false;
    studyPickupCrisisSyncedAtMs = 0;
    await cancelStudyPickupCrisisServerGroup();
    return false;
  }

  await activeProvider.register();
  if (activeProvider.getPermission() !== "granted") return false;
  if (isStale()) return false;

  // 自由時間危機が同じ帯をカバーしているときはお迎え危機を張らない（段あたり2通上限）
  if (freeTimeCrisisCoversPickupBase(desired.fireAt)) {
    await cancelStudyPickupCrisisServerGroup();
    studyPickupCrisisSyncedFireAt = null;
    studyPickupCrisisFullySynced = false;
    studyPickupCrisisSyncedAtMs = 0;
    return true;
  }

  if (
    studyPickupCrisisFullySynced &&
    studyPickupCrisisSyncedFireAt === desired.fireAt &&
    Date.now() - studyPickupCrisisSyncedAtMs < SYNCED_SHORTCIRCUIT_TTL_MS
  ) {
    return true;
  }

  try {
    const sub = await ensurePickupPushSubscription(
      gen,
      () => studyPickupCrisisGen
    );
    if (isStale()) return false;
    if (!sub) {
      console.warn(
        "[push] study-pickup-crisis: PushSubscription 取得失敗（3回試行）"
      );
      return false;
    }

    if (studyPickupCrisisSyncedFireAt !== desired.fireAt) {
      studyPickupCrisisFullySynced = false;
      studyPickupCrisisSyncedAtMs = 0;
      await cancelStudyPickupCrisisServerGroup({ fence: false });
      if (isStale()) {
        studyPickupCrisisSyncedFireAt = null;
        studyPickupCrisisFullySynced = false;
        studyPickupCrisisSyncedAtMs = 0;
        return false;
      }
      studyPickupCrisisSyncedFireAt = desired.fireAt;
    }

    // 旧デッド kind が残ると段あたり3通目になるので掃除
    await purgeObsoleteCrisisKinds(STUDY_PICKUP_CRISIS_PUSH_GROUP, [
      "study_pickup_crisis_4",
    ]);
    if (isStale()) return false;

    const items: SchedulePushItem[] = [];
    const requiredKinds = new Set<string>();

    // 延長推奨はお迎えラダー側（T+14s・1回）。危機グループでは張らない。

    for (const step of STUDY_PICKUP_CRISIS_STEPS) {
      const intendedAt = desired.fireAt + step.offsetMs;
      const fires = resolveLadderStepFires(intendedAt, now, {
        lateJoinMs: LADDER_CATCH_UP_JOIN_MS,
      });
      if (fires == null) continue;

      requiredKinds.add(step.kind);
      requiredKinds.add(step.backupKind);
      const eventLock = `pickup-crisis:${desired.fireAt}`;
      const built = buildStudyPickupCrisisMessage(
        crisisStepIndexToStage(step.stepIndex),
        eventLock
      );
      const backupAt = fires.primary + LADDER_STEP_BACKUP_OFFSET_MS;
      items.push({
        kind: step.kind,
        groupKey: STUDY_PICKUP_CRISIS_PUSH_GROUP,
        dedupeKey: `${STUDY_PICKUP_CRISIS_PUSH_GROUP}:${step.kind}:${desired.fireAt}`,
        fireAt: fires.primary,
        title: built.title,
        body: built.body,
        url: desired.returnUrl,
      });
      items.push({
        kind: step.backupKind,
        groupKey: STUDY_PICKUP_CRISIS_PUSH_GROUP,
        dedupeKey: `${STUDY_PICKUP_CRISIS_PUSH_GROUP}:${step.backupKind}:${desired.fireAt}`,
        fireAt: backupAt,
        title: built.title,
        body: built.body,
        url: desired.returnUrl,
      });
    }

    if (isStale()) return false;
    if (items.length === 0) {
      // 空を成功扱いにすると再試行が止まる（ラダー本体と同じ）
      return false;
    }

    const batch = await scheduleServerPushBatch(items);
    if (isStale()) {
      // 延長タイマー開始後に旧お迎え危機が残らないよう、自分の dedupe を消す
      const latest = studyPickupCrisisDesired;
      if (latest == null || latest.fireAt !== desired.fireAt) {
        try {
          await cancelServerPushDedupeKeys(
            STUDY_PICKUP_CRISIS_PUSH_GROUP,
            items.map((i) => i.dedupeKey),
            latest == null
              ? "pickup-crisis-stale-after-batch"
              : "pickup-crisis-stale-after-batch-old-fireAt"
          );
        } catch {
          /* ignore */
        }
      }
      return false;
    }

    const okKeys = new Set(batch.okDedupeKeys);

    if (!batch.ok) {
      for (const item of items) {
        if (okKeys.has(item.dedupeKey)) continue;
        if (isStale()) return false;
        const ok = await scheduleServerPush(item);
        if (ok) okKeys.add(item.dedupeKey);
        else console.warn(`[push] study-pickup-crisis: ${item.kind} failed`);
      }
    }

    // 本命+backup がすべて載って初めて先取り完了
    let allRequiredOk = true;
    for (const item of items) {
      if (!okKeys.has(item.dedupeKey)) {
        allRequiredOk = false;
        console.warn(
          `[push] study-pickup-crisis: item not scheduled: ${item.kind}`
        );
      }
    }
    for (const k of requiredKinds) {
      const item = items.find((i) => i.kind === k);
      if (!item || !okKeys.has(item.dedupeKey)) {
        allRequiredOk = false;
        console.warn(`[push] study-pickup-crisis: required missing: ${k}`);
      }
    }
    studyPickupCrisisFullySynced = allRequiredOk;
    if (allRequiredOk) studyPickupCrisisSyncedAtMs = Date.now();
    return allRequiredOk;
  } catch (error) {
    console.warn("[push] study-pickup-crisis: schedule skipped", error);
    studyPickupCrisisFullySynced = false;
    studyPickupCrisisSyncedAtMs = 0;
    return false;
  }
}

function upsertStudyPickupCrisisDesired(
  fireAt: number,
  returnUrl: string
): void {
  studyPickupCrisisDesired = {
    fireAt,
    returnUrl,
  };
}

/**
 * 未来ラダー予約前に危機 desired／pending を落とす。
 * fence: false — 直後のラダー upsert を self-discard させない。
 * post-cancel sweep もしない（0/500/2000ms の追撃 cancel がレースになる）。
 */
async function clearStudyPickupCrisisForFutureLadder(): Promise<void> {
  studyPickupCrisisDesired = null;
  studyPickupCrisisSyncedFireAt = null;
  studyPickupCrisisFullySynced = false;
  studyPickupCrisisSyncedAtMs = 0;
  studyPickupCrisisGen += 1;
  await cancelStudyPickupCrisisServerGroup({ fence: false });
}

async function resolveStudyPickupLeadAtScheduleMs(
  fireAt: number
): Promise<number> {
  const prev = studyPickupLadderDesired;
  if (
    prev != null &&
    prev.fireAt === fireAt &&
    Number.isFinite(prev.leadAtScheduleMs)
  ) {
    return prev.leadAtScheduleMs;
  }
  try {
    const { useAppStore } = await import("@/store/useAppStore");
    const reservation = useAppStore.getState().studyPickup;
    if (
      reservation &&
      reservationFireAtMs(reservation) === fireAt &&
      typeof reservation.ladderLeadAtScheduleMs === "number" &&
      Number.isFinite(reservation.ladderLeadAtScheduleMs) &&
      reservation.ladderLeadAtScheduleMs >= 0
    ) {
      return reservation.ladderLeadAtScheduleMs;
    }
    // 永続 lead が無い旧データ: いまの lead を書き戻して以降のリロードを守る
    const lead = Math.max(0, fireAt - Date.now());
    if (reservation && reservationFireAtMs(reservation) === fireAt) {
      useAppStore.getState().setStudyPickupReservation({
        ...reservation,
        ladderLeadAtScheduleMs: lead,
      });
    }
    return lead;
  } catch {
    return Math.max(0, fireAt - Date.now());
  }
}

async function scheduleStudyPickupNotificationUnlocked(
  fireAt: number,
  returnUrl = "/pickup-complete"
): Promise<boolean> {
  if (isPushWindowFullyExpired(fireAt, STUDY_PICKUP_START_BACKUP_MS)) {
    return false;
  }
  clearStudyPickupLadderGraceTimer();
  // 未来ラダーでは危機を起こさない（ホーム戻り後の危機復活を構造的に禁止）。
  // 危機は awaiting / crisis-only（onStudyPickupAwaitingContinue）のみ。
  await clearStudyPickupCrisisForFutureLadder();

  deferredPickupLadder = null;
  const leadAtScheduleMs = await resolveStudyPickupLeadAtScheduleMs(fireAt);
  studyPickupLadderDesired = { fireAt, returnUrl, leadAtScheduleMs };
  return await syncStudyPickupLadderServerPushUnlocked();
}

/** prepare / FG 用。同一 fireAt の短ラダー判定（初回 lead 固定） */
export function resolveStudyPickupLadderShortFreeTime(
  fireAt: number,
  now = Date.now()
): boolean {
  const desired = studyPickupLadderDesired;
  if (
    desired != null &&
    desired.fireAt === fireAt &&
    Number.isFinite(desired.leadAtScheduleMs)
  ) {
    return shouldUseShortFreeTimeLadder(desired.leadAtScheduleMs);
  }
  // desired 未復元時は一時フォールバック。schedule が store の ladderLeadAtScheduleMs を読む
  return shouldUseShortFreeTimeLadder(fireAt - now);
}

/** 先行お迎え：未来予約のラダーのみ。危機は完了待ち移行時に別途 */
export async function scheduleStudyPickupNotification(
  fireAt: number,
  returnUrl = "/pickup-complete"
): Promise<boolean> {
  return await withPickupPushLock(() =>
    scheduleStudyPickupNotificationUnlocked(fireAt, returnUrl)
  );
}

/**
 * ストアを真実源にしたお迎え Push の単一入口。
 * 未来予約があるのに cancel-all しない（resolveStudyPickupPushIntent の不変条件）。
 */
export async function reconcileStudyPickupPushFromStore(
  reason: string,
  options?: { forceCancel?: boolean }
): Promise<boolean> {
  return await withPickupPushLock(async () => {
    try {
      const { useAppStore } = await import("@/store/useAppStore");
      const s = useAppStore.getState();
      const intent = resolveStudyPickupPushIntent(
        {
          studyPickup: s.studyPickup,
          studyPickupAwaitingContinue: s.studyPickupAwaitingContinue,
          isStudying: s.isStudying,
          studyingStartedAt: s.studyingStartedAt,
          currentBlock: s.currentBlock,
        },
        { forceCancel: options?.forceCancel }
      );
      console.info("[push] study-pickup: reconcile", {
        caller: reason,
        action: intent.action,
        why: intent.reason,
      });

      switch (intent.action) {
        case "cancel-all":
          await cancelStudyPickupNotificationUnlocked();
          return false;
        case "schedule-ladder":
          // ラダーのみ（危機は付けない — intentional-home 後の復活防止）
          return await scheduleStudyPickupNotificationUnlocked(
            intent.fireAt,
            intent.returnUrl
          );
        case "crisis-only":
          return await onStudyPickupAwaitingContinueUnlocked(
            intent.fireAt,
            intent.returnUrl
          );
        case "cancel-crisis-only":
          await cancelStudyPickupCrisisNotificationUnlocked();
          return true;
        default:
          return false;
      }
    } catch (error) {
      console.warn("[push] study-pickup: reconcile failed", { reason, error });
      return false;
    }
  });
}

/**
 * ストア上の未来予約からお迎え Push を確実に起こす。
 * desired 消失・冷起動・FT cancel / intentional-home 後の自己修復用。
 */
export async function ensureStudyPickupScheduledFromStore(): Promise<boolean> {
  return reconcileStudyPickupPushFromStore("ensure-from-store");
}

/** 指定 fireAt のラダー必須段が直近 sync で揃っているか */
export function isStudyPickupLadderSynced(fireAt: number): boolean {
  return studyPickupLadderSyncedFireAt === fireAt;
}

/** お迎えラダーの送信前準備スナップショット */
export function getStudyPickupLadderPrepareSnapshot(fireAt: number): {
  requiredReady: boolean;
  softIncomplete: boolean;
} {
  const requiredReady = studyPickupLadderSyncedFireAt === fireAt;
  return {
    requiredReady,
    softIncomplete: requiredReady ? studyPickupSoftIncomplete : true,
  };
}

/** ラダーのみキャンセル（危機は残す）。backup 猶予付き */
export async function cancelStudyPickupLadderNotification(
  options?: { graceFromFireAt?: number }
): Promise<void> {
  studyPickupLadderDesired = null;
  studyPickupLadderSyncedFireAt = null;
  studyPickupSoftIncomplete = false;
  studyPickupLadderWritingFireAt = null;
  clearStudyPickupLadderCatchUpAnchor();
  studyPickupLadderGen += 1;
  clearStudyPickupLadderGraceTimer();

  const fireAt = options?.graceFromFireAt;
  if (fireAt == null) {
    await cancelStudyPickupLadderServerGroup();
    return;
  }

  const graceLeft = Math.max(
    0,
    fireAt + STUDY_PICKUP_END_NOTICE_GRACE_MS - Date.now()
  );
  if (graceLeft === 0) {
    await cancelStudyPickupLadderServerGroup();
    return;
  }

  studyPickupLadderGraceTimer = setTimeout(() => {
    studyPickupLadderGraceTimer = null;
    void cancelStudyPickupLadderServerGroup();
  }, graceLeft);
}

async function cancelStudyPickupCrisisNotificationUnlocked(
  options?: { purge?: boolean }
): Promise<void> {
  const lockKey =
    studyPickupCrisisDesired != null
      ? `pickup-crisis:${studyPickupCrisisDesired.fireAt}`
      : null;
  studyPickupCrisisDesired = null;
  studyPickupCrisisSyncedFireAt = null;
  studyPickupCrisisFullySynced = false;
  studyPickupCrisisSyncedAtMs = 0;
  studyPickupCrisisGen += 1;
  const gen = studyPickupCrisisGen;
  if (lockKey) clearStableCrisisMessages(lockKey);
  await cancelStudyPickupCrisisServerGroup({ purge: options?.purge });
  schedulePostCancelSweep(
    STUDY_PICKUP_CRISIS_PUSH_GROUP,
    () =>
      studyPickupCrisisGen === gen && studyPickupCrisisDesired == null,
    "study-pickup-crisis-cancel-sweep",
    options?.purge ? [0, 500, 2_000] : [0, 500, 2_000],
    { purge: options?.purge === true }
  );
}

/** 危機のみキャンセル。purge で行削除 */
export async function cancelStudyPickupCrisisNotification(
  options?: { purge?: boolean }
): Promise<void> {
  await withPickupPushLock(() =>
    cancelStudyPickupCrisisNotificationUnlocked(options)
  );
}

async function onStudyPickupAwaitingContinueUnlocked(
  reservationFireAt: number,
  returnUrl = "/pickup-complete"
): Promise<boolean> {
  // 完了待ち: 危機は張らない。延長推奨は T+14s に1回強制。
  await cancelStudyPickupLadderNotification({
    graceFromFireAt: reservationFireAt,
  });
  await cancelStudyPickupCrisisNotificationUnlocked();
  await forceScheduleExtendRecommend({
    eventAt: reservationFireAt,
    returnUrl,
    variant: "pickup",
  });
  return true;
}

/**
 * 予約時刻到来〜完了待ち:
 * - ラダーは猶予後に消す
 * - 危機は張らない／延長推奨は T+14s に1回
 */
export async function onStudyPickupAwaitingContinue(
  reservationFireAt: number,
  returnUrl = "/pickup-complete"
): Promise<boolean> {
  return withPickupPushLock(() =>
    onStudyPickupAwaitingContinueUnlocked(reservationFireAt, returnUrl)
  );
}

async function cancelStudyPickupNotificationUnlocked(): Promise<void> {
  clearStudyPickupLadderGraceTimer();
  deferredPickupLadder = null;
  studyPickupLadderDesired = null;
  studyPickupCrisisDesired = null;
  studyPickupLadderSyncedFireAt = null;
  studyPickupSoftIncomplete = false;
  studyPickupLadderWritingFireAt = null;
  clearStudyPickupLadderCatchUpAnchor();
  studyPickupCrisisSyncedFireAt = null;
  studyPickupCrisisFullySynced = false;
  studyPickupCrisisSyncedAtMs = 0;
  studyPickupLadderGen += 1;
  studyPickupCrisisGen += 1;
  const ladderGen = studyPickupLadderGen;
  const crisisGen = studyPickupCrisisGen;
  await cancelStudyPickupLadderServerGroup();
  await cancelStudyPickupCrisisServerGroup();
  schedulePostCancelSweep(
    STUDY_PICKUP_PUSH_GROUP,
    () =>
      studyPickupLadderGen === ladderGen && studyPickupLadderDesired == null,
    "study-pickup-ladder-cancel-sweep"
  );
  schedulePostCancelSweep(
    STUDY_PICKUP_CRISIS_PUSH_GROUP,
    () =>
      studyPickupCrisisGen === crisisGen && studyPickupCrisisDesired == null,
    "study-pickup-crisis-cancel-sweep"
  );
}

/**
 * 勉強開始・予約破棄など：ラダーも危機も消す。
 * 未来予約がストアにあるときは force でも明示 reason 以外では消さない（張り直す）。
 */
export async function cancelStudyPickupNotification(
  options?: { force?: boolean; reason?: string }
): Promise<void> {
  const reason = options?.reason ?? "unspecified";
  let blocked = false;
  await withPickupPushLock(async () => {
    try {
      const { useAppStore } = await import("@/store/useAppStore");
      const {
        hasFutureStudyPickupBooking,
        reservationFireAtMs,
      } = await import("@/lib/studyPickup");
      const { shouldProtectFutureStudyPickup } = await import(
        "./studyPickupPushGuard"
      );
      const s = useAppStore.getState();
      const hasFuture = hasFutureStudyPickupBooking(
        s.studyPickup,
        s.studyPickupAwaitingContinue
      );
      if (
        shouldProtectFutureStudyPickup(hasFuture, {
          force: options?.force,
          reason,
        })
      ) {
        blocked = true;
        console.warn(
          "[push] study-pickup: cancel blocked — future booking kept",
          { reason, force: Boolean(options?.force) }
        );
        await scheduleStudyPickupNotificationUnlocked(
          reservationFireAtMs(s.studyPickup!),
          "/pickup-complete"
        );
        return;
      }
    } catch (error) {
      console.warn(
        "[push] study-pickup: cancel guard failed — falling through",
        error
      );
    }
    await cancelStudyPickupNotificationUnlocked();
  });

  if (blocked || !options?.force) {
    const fireAt = studyPickupCrisisDesired?.fireAt ?? null;
    if (fireAt != null) {
      void retryNotificationSchedule(
        () => syncStudyPickupCrisisServerPush(),
        () => studyPickupCrisisDesired?.fireAt !== fireAt
      );
    }
  }
}

/**
 * お迎えから勉強を始められたときの肯定通知。
 * 時間通りでも、延長推奨・延長休憩のあとでも送る。
 * 危機・ラダーの cancel のあとに呼ぶ（別グループなので消えない）。
 */
export async function scheduleStudyPickupOnTimePraise(
  reservationFireAt: number,
  returnUrl = "/session"
): Promise<void> {
  const now = Date.now();

  await activeProvider.register();
  if (activeProvider.getPermission() !== "granted") return;

  try {
    await cancelServerPushGroup(
      STUDY_PICKUP_PRAISE_PUSH_GROUP,
      "pickup-praise-orphan-before-write",
      { fence: false }
    );
  } catch {
    /* ignore */
  }

  const praise = buildStudyPickupOnTimePraiseMessage();
  // スタート直後にすぐ届くよう数秒後（アプリ内にいても通知として残る）
  const fireAt = Math.max(now + 2_000, now);
  try {
    const sub = await ensurePushSubscription();
    if (!sub) {
      console.warn("[push] study-pickup-praise: PushSubscription なし");
      return;
    }
    const ok = await scheduleServerPush({
      kind: "study_pickup_praise_on_time",
      groupKey: STUDY_PICKUP_PRAISE_PUSH_GROUP,
      dedupeKey: `${STUDY_PICKUP_PRAISE_PUSH_GROUP}:${reservationFireAt}:${fireAt}`,
      fireAt,
      title: praise.title,
      body: praise.body,
      url: returnUrl,
    });
    if (!ok) console.warn("[push] study-pickup-praise: schedule failed");
  } catch (error) {
    console.warn("[push] study-pickup-praise: schedule skipped", error);
  }
}

/** 勉強内容更新時に未送信のお迎え Push 本文を差し替え */
export function refreshStudyPickupPushMessage(): void {
  const now = Date.now();
  if (
    studyPickupLadderDesired &&
    !isPushWindowFullyExpired(
      studyPickupLadderDesired.fireAt,
      STUDY_PICKUP_START_BACKUP_MS,
      now
    )
  ) {
    void syncStudyPickupLadderServerPush();
  }
  if (studyPickupCrisisDesired) {
    const hasFuture =
      studyPickupCrisisDesired.fireAt +
        STUDY_PICKUP_EXTEND_RECOMMEND_OFFSET_MS >
        now ||
      STUDY_PICKUP_CRISIS_STEPS.some(
        (step) => studyPickupCrisisDesired!.fireAt + step.offsetMs > now
      );
    if (hasFuture) void syncStudyPickupCrisisServerPush();
  }
}

export { FREE_TIME_NOTIFICATION_GROUP, purgeLegacyLocalSchedulesOnce };
