"use client";

import { getServiceWorkerUrl } from "@/lib/swUrl";
import { isServerPushAllowed } from "@/lib/push/serverPushAccess";
import { collectLadderCoveredDedupeKeys } from "@/lib/push/ladderBatchCoverage";
import {
  PUSH_TRUST_TTL_MS,
  PUSH_VALIDATE_MIN_INTERVAL_MS,
  isTrustedEndpointFresh,
  shouldAllowResubscribeAfterGone,
  shouldPersistOnTtlShortCircuit,
  shouldValidateOnRecover,
  trustActionAfterValidation,
  type PushValidationStatus,
} from "@/lib/push/pushTrustPolicy";
import {
  isFencedPushGroup,
  type FenceOperationType,
} from "@/lib/push/fence/constants";
import {
  applyFenceSnapshotFromServer,
  beginFenceIntent,
  beginFenceOp,
  buildFenceEnvelope,
  resolveCrisisExtendOperation,
  rotateFenceIdsAfterReject,
} from "@/lib/push/fence/clientState";

const SW_READY_TIMEOUT_MS = 5_000;

/**
 * 死んだ PushSubscription 連鎖を防ぐ:
 * 1) 生存確認前に DB へ再 upsert しない
 * 2) このタブで alive 確認済みになるまで FG を黙らせない
 * 3) gone なら端末 unsubscribe → 新規 subscribe（無限再登録はしない）
 */
const PUSH_SUB_TRUSTED_AT_KEY = "astrofocus:push-sub-trusted-at";
const PUSH_SUB_TRUSTED_ENDPOINT_KEY = "astrofocus:push-sub-trusted-endpoint";

/** このタブで probe 済み／ストレージ復元済みの生きている endpoint */
let sessionAliveEndpoint: string | null = null;
/** TTL 内でも gone 確定した endpoint（FG mute を即座に外す） */
let invalidatedEndpoint: string | null = null;
let lastValidateAtMs: number | null = null;
let lastValidateStatus: PushValidationStatus | null = null;
let validateInFlight: Promise<PushValidationStatus> | null = null;
let consecutiveGoneResubscribes = 0;

function readTrustedStorage(): {
  endpoint: string | null;
  atMs: number | null;
} {
  if (typeof window === "undefined") {
    return { endpoint: null, atMs: null };
  }
  try {
    const endpoint = localStorage.getItem(PUSH_SUB_TRUSTED_ENDPOINT_KEY);
    const atMs = Number(localStorage.getItem(PUSH_SUB_TRUSTED_AT_KEY) || 0);
    return {
      endpoint,
      atMs: Number.isFinite(atMs) && atMs > 0 ? atMs : null,
    };
  } catch {
    return { endpoint: null, atMs: null };
  }
}

function markPushSubscriptionTrusted(endpoint: string): void {
  sessionAliveEndpoint = endpoint;
  if (invalidatedEndpoint === endpoint) invalidatedEndpoint = null;
  consecutiveGoneResubscribes = 0;
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PUSH_SUB_TRUSTED_AT_KEY, String(Date.now()));
    localStorage.setItem(PUSH_SUB_TRUSTED_ENDPOINT_KEY, endpoint);
  } catch {
    /* ignore */
  }
}

function clearPushSubscriptionTrusted(): void {
  sessionAliveEndpoint = null;
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(PUSH_SUB_TRUSTED_AT_KEY);
    localStorage.removeItem(PUSH_SUB_TRUSTED_ENDPOINT_KEY);
  } catch {
    /* ignore */
  }
}

function markPushSubscriptionInvalidated(endpoint: string): void {
  invalidatedEndpoint = endpoint;
  clearPushSubscriptionTrusted();
}

/** 直近で alive 確認済みならメモリに戻し、再 probe を避ける（gone 確定分は除外） */
function isSessionAliveEndpoint(endpoint: string): boolean {
  if (sessionAliveEndpoint === endpoint) {
    if (invalidatedEndpoint === endpoint) return false;
    return true;
  }
  const stored = readTrustedStorage();
  const fresh = isTrustedEndpointFresh({
    endpoint,
    trustedEndpoint: stored.endpoint,
    trustedAtMs: stored.atMs,
    ttlMs: PUSH_TRUST_TTL_MS,
    invalidatedEndpoint,
  });
  if (fresh) {
    sessionAliveEndpoint = endpoint;
    return true;
  }
  return false;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** serviceWorker.ready が固まる環境向け。タイムアウト後は既存登録／再登録で代替 */
export async function serviceWorkerReadyWithTimeout(): Promise<ServiceWorkerRegistration | null> {
  if (!isWebPushSupported()) return null;
  try {
    const timeout = new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), SW_READY_TIMEOUT_MS);
    });
    const raced = await Promise.race([
      navigator.serviceWorker.ready,
      timeout,
    ]);
    if (raced) return raced;

    const existing = await navigator.serviceWorker.getRegistration("/");
    if (existing?.active) return existing;

    console.warn("[push] serviceWorker.ready timed out — re-registering");
    return await navigator.serviceWorker.register(getServiceWorkerUrl(), {
      scope: "/",
    });
  } catch {
    return null;
  }
}

export async function fetchVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch("/api/push/vapid-public-key", {
      method: "GET",
      credentials: "same-origin",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { publicKey?: string | null };
    return data.publicKey ?? null;
  } catch {
    return null;
  }
}

/**
 * 既存の PushSubscription があるか（新規 subscribe はしない）。
 * 権限だけあって購読が無いとき FG を黙らせない判定用。
 */
export async function hasExistingPushSubscription(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  if (Notification.permission !== "granted") return false;
  try {
    const reg =
      (await navigator.serviceWorker.getRegistration("/")) ??
      (await navigator.serviceWorker.getRegistration());
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}

/**
 * サーバー到達が期待できる購読か。
 * 「端末に購読オブジェクトがある」だけでは true にしない。
 * 最近 alive 検証された trusted のみ（gone 確定は TTL 内でも false）。
 */
export async function hasTrustedPushSubscription(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  if (Notification.permission !== "granted") return false;
  try {
    const reg =
      (await navigator.serviceWorker.getRegistration("/")) ??
      (await navigator.serviceWorker.getRegistration());
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    if (!sub?.endpoint) return false;
    return isSessionAliveEndpoint(sub.endpoint);
  } catch {
    return false;
  }
}

/**
 * FG ラダー／危機を黙らせるか。
 * 生存確認済み（trusted）のときだけ true。
 * ゾンビ購読・gone 確定では false → FG 本命 fallback。
 */
export async function shouldMuteForegroundLadder(): Promise<boolean> {
  return hasTrustedPushSubscription();
}

async function unsubscribeQuietly(
  subscription: PushSubscription | null | undefined
): Promise<void> {
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  try {
    await subscription.unsubscribe();
  } catch {
    /* ignore */
  }
  // サーバ側の死んだ行も掃除（失敗しても無視）
  if (endpoint && isServerPushAllowed()) {
    try {
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
    } catch {
      /* ignore */
    }
  }
}

async function validateSubscriptionOnServer(
  subscription: PushSubscription
): Promise<"alive" | "gone" | "unknown"> {
  if (!isServerPushAllowed()) return "unknown";
  const json = subscription.toJSON();
  const endpoint = json.endpoint;
  if (!endpoint || !json.keys?.p256dh || !json.keys?.auth) return "gone";
  try {
    const res = await fetch("/api/push/validate-subscription", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        keys: {
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      gone?: boolean;
    };
    if (res.ok && data.ok) return "alive";
    if (data.gone) return "gone";
    return "unknown";
  } catch {
    return "unknown";
  }
}

async function subscribeFresh(
  registration: ServiceWorkerRegistration
): Promise<PushSubscription | null> {
  const publicKey = await fetchVapidPublicKey();
  if (!publicKey) return null;

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
  });

  // 新規 endpoint に probe は不要（空バナーの原因）。実配信の 410 で掃除。
  try {
    await persistSubscription(subscription);
    markPushSubscriptionTrusted(subscription.endpoint);
    return subscription;
  } catch (error) {
    console.warn("[push] persist fresh failed", error);
    clearPushSubscriptionTrusted();
    await unsubscribeQuietly(subscription);
    return null;
  }
}

/**
 * validate-subscription（probe）を single-flight + 間隔付きで実行。
 * SW は astrofocus-sub-probe を表示しない。
 */
async function refreshPushSubscriptionTrust(
  subscription: PushSubscription | null,
  options?: { force?: boolean }
): Promise<PushValidationStatus> {
  if (validateInFlight) return validateInFlight;

  const force = options?.force === true;
  const plan = shouldValidateOnRecover({
    force,
    lastValidateAtMs,
    minIntervalMs: PUSH_VALIDATE_MIN_INTERVAL_MS,
  });
  if (!plan.run) {
    if (!subscription?.endpoint) return "no-sub";
    if (invalidatedEndpoint === subscription.endpoint) return "gone";
    if (isSessionAliveEndpoint(subscription.endpoint)) return "alive";
    return lastValidateStatus ?? "unknown";
  }

  validateInFlight = (async (): Promise<PushValidationStatus> => {
    lastValidateAtMs = Date.now();
    if (!subscription?.endpoint) {
      lastValidateStatus = "no-sub";
      clearPushSubscriptionTrusted();
      return "no-sub";
    }
    const status = await validateSubscriptionOnServer(subscription);
    lastValidateStatus = status;
    const action = trustActionAfterValidation(status);
    if (action === "mark-trusted") {
      markPushSubscriptionTrusted(subscription.endpoint);
    } else if (action === "clear-trusted") {
      if (status === "gone") {
        markPushSubscriptionInvalidated(subscription.endpoint);
      } else {
        clearPushSubscriptionTrusted();
      }
    }
    return status;
  })();

  try {
    return await validateInFlight;
  } finally {
    validateInFlight = null;
  }
}

/**
 * 他アプリ通知との同時表示後など、配信が止まったあとの最小復帰。
 * - 詰まった自前通知を閉じる
 * - recover では TTL があっても validate を走らせる（間隔・single-flight 付き）
 * - gone なら trusted 解除＋FG fallback。無限再登録はしない
 * - forceRefresh 時は信頼を捨てて張り直す
 */
export async function recoverPushDeliveryOnForeground(
  options?: { forceRefresh?: boolean }
): Promise<PushSubscription | null> {
  if (!isServerPushAllowed()) return null;
  if (!isWebPushSupported()) return null;
  if (Notification.permission !== "granted") return null;

  const registration = await serviceWorkerReadyWithTimeout();
  if (registration) {
    try {
      const notes = await registration.getNotifications();
      for (const n of notes) {
        const tag = String(n.tag || "");
        if (tag.startsWith("astrofocus")) n.close();
      }
    } catch {
      /* ignore */
    }
  }

  // タブ内短絡を外し、recover 経路で validate できるようにする
  sessionAliveEndpoint = null;

  if (options?.forceRefresh) {
    clearPushSubscriptionTrusted();
    invalidatedEndpoint = null;
    consecutiveGoneResubscribes = 0;
    if (registration) {
      const existing = await registration.pushManager.getSubscription();
      if (existing) await unsubscribeQuietly(existing);
      return subscribeFresh(registration);
    }
    return null;
  }

  if (!registration) return ensurePushSubscription();

  const existing = await registration.pushManager.getSubscription();
  const status = await refreshPushSubscriptionTrust(existing, { force: false });

  if (status === "alive" && existing) {
    try {
      await persistSubscription(existing);
    } catch (error) {
      console.warn("[push] persist after recover-alive failed", error);
    }
    return existing;
  }

  if (status === "gone") {
    if (existing) await unsubscribeQuietly(existing);
    if (
      !shouldAllowResubscribeAfterGone({
        consecutiveGoneResubscribes,
      })
    ) {
      console.warn(
        "[push] gone resubscribe suppressed — FG fallback without Push"
      );
      return null;
    }
    consecutiveGoneResubscribes += 1;
    return subscribeFresh(registration);
  }

  // unknown / no-sub: 信頼なしで ensure（FG は mute されない）
  return ensurePushSubscription();
}

export async function ensurePushSubscription(): Promise<PushSubscription | null> {
  if (!isServerPushAllowed()) return null;
  if (!isWebPushSupported()) return null;
  if (Notification.permission !== "granted") return null;

  const registration = await serviceWorkerReadyWithTimeout();
  if (!registration) {
    console.warn("[push] no service worker registration");
    return null;
  }

  const existing = await registration.pushManager.getSubscription();

  if (existing) {
    const endpoint = existing.endpoint;

    // gone 確定 endpoint は TTL 短絡しない（再 upsert 禁止）
    if (invalidatedEndpoint === endpoint) {
      await unsubscribeQuietly(existing);
      if (
        !shouldAllowResubscribeAfterGone({
          consecutiveGoneResubscribes,
        })
      ) {
        return null;
      }
      consecutiveGoneResubscribes += 1;
      return subscribeFresh(registration);
    }

    // 既に alive（このタブ or 直近 TTL 内）→ 再 probe しない。
    // persist はしない（gone 後のゾンビ DB 復活を防ぐ）。
    if (isSessionAliveEndpoint(endpoint)) {
      if (shouldPersistOnTtlShortCircuit()) {
        try {
          await persistSubscription(existing);
        } catch (error) {
          console.warn("[push] persist session-alive failed — refreshing", error);
          clearPushSubscriptionTrusted();
          await unsubscribeQuietly(existing);
          return subscribeFresh(registration);
        }
      }
      return existing;
    }

    // ★ 生存確認前に upsert しない（死んだ購読の復活を防ぐ）
    const status = await refreshPushSubscriptionTrust(existing, { force: true });
    if (status === "alive") {
      try {
        await persistSubscription(existing);
        return existing;
      } catch (error) {
        console.warn("[push] persist after alive failed — refreshing", error);
        clearPushSubscriptionTrusted();
        await unsubscribeQuietly(existing);
        return subscribeFresh(registration);
      }
    }

    if (status === "gone") {
      console.warn("[push] dead local subscription — unsubscribing");
      await unsubscribeQuietly(existing);
      if (
        !shouldAllowResubscribeAfterGone({
          consecutiveGoneResubscribes,
        })
      ) {
        return null;
      }
      consecutiveGoneResubscribes += 1;
      return subscribeFresh(registration);
    }

    // 確認不能: 信頼は付けない（FG 補助は残す）が、DB に無いと dispatch 先が消えるので persist は試す
    clearPushSubscriptionTrusted();
    try {
      await persistSubscription(existing);
    } catch (error) {
      console.warn("[push] persist on unknown probe failed — refreshing", error);
      await unsubscribeQuietly(existing);
      return subscribeFresh(registration);
    }
    return existing;
  }

  return subscribeFresh(registration);
}

async function persistSubscription(
  subscription: PushSubscription
): Promise<void> {
  if (!isServerPushAllowed()) {
    throw new Error("push subscribe skipped: no signed-in session");
  }
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error("push subscribe failed: incomplete subscription keys");
  }

  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    }),
  });
  if (!res.ok) {
    throw new Error(`push subscribe failed: HTTP ${res.status}`);
  }
}

export async function enableWebPushFromUserGesture(): Promise<{
  ok: boolean;
  permission: NotificationPermission | "unsupported";
  error?: string;
}> {
  if (!isWebPushSupported()) {
    return { ok: false, permission: "unsupported", error: "unsupported" };
  }

  // ユーザージェスチャー中に先に許可を取る（SW 登録 await 後だと iOS でダイアログが出ない）
  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    return { ok: false, permission, error: "denied" };
  }

  try {
    await navigator.serviceWorker.register(getServiceWorkerUrl(), {
      scope: "/",
    });
    const reg = await serviceWorkerReadyWithTimeout();
    if (!reg) {
      return { ok: false, permission, error: "sw_register_failed" };
    }
  } catch {
    return { ok: false, permission, error: "sw_register_failed" };
  }

  try {
    const sub = await ensurePushSubscription();
    if (!sub) {
      return { ok: false, permission, error: "subscribe_failed" };
    }
    // 購読できた時点で有効化成功。テスト失敗でもホーム追加〜通知オン動線は進める
    const test = await sendTestPush();
    if (!test.ok) {
      console.warn("[push] test push failed after subscribe", test.error);
      // 410 でサーバ側購読が消えた直後: 一度だけ張り直す
      clearPushSubscriptionTrusted();
      await unsubscribeQuietly(sub);
      const refreshed = await ensurePushSubscription();
      if (refreshed) {
        const retry = await sendTestPush();
        if (!retry.ok) {
          console.warn("[push] test push still failed after refresh", retry.error);
        }
      }
    }
    return { ok: true, permission };
  } catch {
    return { ok: false, permission, error: "subscribe_failed" };
  }
}

export type ScheduleFenceOptions = {
  nextDesired?: { fireAtMs: number; returnUrl: string };
  operationType?: FenceOperationType;
};

function attachFenceFields(
  groupKey: string,
  options?: ScheduleFenceOptions
): Record<string, unknown> | { error: string } {
  const env = buildFenceEnvelope(groupKey);
  if (!env) return {};
  const operationType =
    options?.operationType ??
    (options?.nextDesired
      ? resolveCrisisExtendOperation({
          nextFireAtMs: options.nextDesired.fireAtMs,
        })
      : "clear");
  if (
    (operationType === "set" ||
      operationType === "extend" ||
      operationType === "replace") &&
    !options?.nextDesired
  ) {
    return { error: "fenced schedule requires nextDesired" };
  }
  return {
    opId: env.opId,
    intentId: env.intentId,
    operationType,
    expectedRevision: env.expectedRevision,
    observedContentSeq: env.observedContentSeq,
    observedDesiredHash: env.observedDesiredHash,
    nextDesired: options?.nextDesired,
  };
}

function ingestFenceResponse(
  groupKey: string,
  data: Record<string, unknown>,
  httpStatus: number
): void {
  if (!isFencedPushGroup(groupKey)) return;
  applyFenceSnapshotFromServer(groupKey, data);
  if (httpStatus === 409) {
    rotateFenceIdsAfterReject(groupKey);
  } else if (httpStatus >= 200 && httpStatus < 300) {
    beginFenceOp(groupKey);
  }
}

export async function scheduleServerPush(
  input: {
    kind: string;
    groupKey: string;
    dedupeKey: string;
    fireAt: number;
    title: string;
    body: string;
    url: string;
  },
  fenceOptions?: ScheduleFenceOptions
): Promise<boolean> {
  if (!isServerPushAllowed()) return false;
  const startedAtMs = Date.now();
  try {
    const fence = isFencedPushGroup(input.groupKey)
      ? attachFenceFields(input.groupKey, fenceOptions)
      : {};
    if ("error" in fence && fence.error) {
      console.warn(`[push] schedule fence error kind=${input.kind}`, fence.error);
      return false;
    }
    const res = await fetch("/api/push/schedule", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, ...fence }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (isFencedPushGroup(input.groupKey)) {
      ingestFenceResponse(input.groupKey, data, res.status);
    }
    if (!res.ok) {
      // already-sent-other-fire は新しい fire_at の予約を保証しない → 成功扱いにしない
      console.warn(
        `[push] schedule failed kind=${input.kind} status=${res.status}`,
        JSON.stringify(data).slice(0, 200)
      );
      return false;
    }
    // cancel が挟まったら upsert 成功扱いにしない（discard 失敗でも残すと「消したのに届く」）
    if (wasCancelledAfter(input.groupKey, startedAtMs)) {
      await discardWritesIfCancelledDuringSchedule(
        input.groupKey,
        [input.dedupeKey],
        startedAtMs
      );
      return false;
    }
    return true;
  } catch (error) {
    console.warn(`[push] schedule network error kind=${input.kind}`, error);
    return false;
  }
}

export type SchedulePushItem = {
  kind: string;
  groupKey: string;
  dedupeKey: string;
  fireAt: number;
  title: string;
  body: string;
  url: string;
};

/** ラダー全段を1リクエストで予約（途中サスペンド耐性） */
export async function scheduleServerPushBatch(
  items: SchedulePushItem[],
  fenceOptions?: ScheduleFenceOptions
): Promise<{
  /** 書き込み／unchanged／同 fire already-sent の成功。other-fire は含まない */
  ok: boolean;
  okCount: number;
  total: number;
  okDedupeKeys: string[];
  /**
   * ラダー充足用。ok に加え、同一イベント・同一 dedupe・同一 group の
   * already-sent-other-fire のみカバレッジとして含む（新 fire_at 成功ではない）。
   */
  coveredDedupeKeys: string[];
}> {
  if (items.length === 0) {
    return {
      ok: true,
      okCount: 0,
      total: 0,
      okDedupeKeys: [],
      coveredDedupeKeys: [],
    };
  }
  if (!isServerPushAllowed()) {
    return {
      ok: false,
      okCount: 0,
      total: items.length,
      okDedupeKeys: [],
      coveredDedupeKeys: [],
    };
  }
  const startedAtMs = Date.now();
  const isFreeTimeBatch = items.some((i) => i.groupKey === "v4-free-time");
  const fireAts = items.map((i) => i.fireAt);
  const fireAtMin = Math.min(...fireAts);
  const fireAtMax = Math.max(...fireAts);
  if (isFreeTimeBatch) {
    const { emitFreeTimePushDebugBeacon } = await import(
      "@/lib/push/debugBeacon"
    );
    const endsAtParsed = Number(items[0]?.dedupeKey.split(":").pop());
    emitFreeTimePushDebugBeacon("schedule-batch-fetch", {
      url: "/api/push/schedule-batch",
      method: "POST",
      groupKey: "v4-free-time",
      itemCount: items.length,
      fireAt: fireAtMin,
      fireAtMin,
      fireAtMax,
      endsAt: Number.isFinite(endsAtParsed) ? endsAtParsed : null,
      phase: "client-fetch",
    });
  }
  try {
    const groupKeys = new Set(items.map((i) => i.groupKey));
    const soleGroup =
      groupKeys.size === 1 ? [...groupKeys][0]! : null;
    const fence =
      soleGroup && isFencedPushGroup(soleGroup)
        ? attachFenceFields(soleGroup, fenceOptions)
        : {};
    if ("error" in fence && fence.error) {
      console.warn("[push] schedule-batch fence error", fence.error);
      return {
        ok: false,
        okCount: 0,
        total: items.length,
        okDedupeKeys: [],
        coveredDedupeKeys: [],
      };
    }
    const res = await fetch("/api/push/schedule-batch", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items, ...fence }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      okCount?: number;
      total?: number;
      skipCount?: number;
      error?: string;
      revision?: string;
      content_seq?: string;
      contentSeq?: string;
      desired_hash?: string;
      desired_fire_at_ms?: string | null;
      cancel_epoch?: string;
      results?: {
        dedupeKey: string;
        ok: boolean;
        skipped?: string;
        error?: string;
        fireAt?: string;
        groupKey?: string;
      }[];
    };
    if (soleGroup && isFencedPushGroup(soleGroup)) {
      ingestFenceResponse(soleGroup, data as Record<string, unknown>, res.status);
    }
    if (isFreeTimeBatch) {
      const { emitFreeTimePushDebugBeacon } = await import(
        "@/lib/push/debugBeacon"
      );
      emitFreeTimePushDebugBeacon("schedule-batch-result", {
        url: "/api/push/schedule-batch",
        method: "POST",
        groupKey: "v4-free-time",
        httpStatus: res.status,
        ok: Boolean(data.ok) && res.ok,
        okCount: data.okCount ?? 0,
        total: data.total ?? items.length,
        skipCount: data.skipCount ?? 0,
        error: typeof data.error === "string" ? data.error : null,
        itemCount: items.length,
        fireAtMin,
        fireAtMax,
      });
    }
    if (!res.ok) {
      console.warn(
        `[push] schedule-batch failed status=${res.status}`,
        JSON.stringify(data).slice(0, 300)
      );
      return {
        ok: false,
        okCount: 0,
        total: items.length,
        okDedupeKeys: [],
        coveredDedupeKeys: [],
      };
    }
    // 書き込み成功は r.ok のみ。already-sent（同 fire）は route が ok:true。
    // already-sent-other-fire は ok:false のまま（新 fire_at 未保証）。
    // ラダー充足は coveredDedupeKeys（同一イベント sent のみ追加）。
    const results = data.results ?? [];
    const okDedupeKeys = results.filter((r) => r.ok).map((r) => r.dedupeKey);
    const coveredDedupeKeys = collectLadderCoveredDedupeKeys(items, results);
    const okCount = data.okCount ?? okDedupeKeys.length;
    const total = data.total ?? items.length;
    const skipCount =
      data.skipCount ?? results.filter((r) => Boolean(r.skipped)).length;
    const skipReasons = results
      .filter((r) => r.skipped)
      .map((r) => ({
        skipped: r.skipped,
        fireAt: r.fireAt,
        groupKey: r.groupKey,
        dedupeKey: r.dedupeKey,
      }));
    console.info("[push] schedule-batch result", {
      total,
      okCount,
      coveredCount: coveredDedupeKeys.length,
      skipCount,
      skipReasons,
      items: results.map((r) => ({
        fireAt: r.fireAt,
        groupKey: r.groupKey,
        skipped: r.skipped,
        error: r.error,
        ok: r.ok,
      })),
    });
    if (okCount < total) {
      const failed = results.filter((r) => !r.ok);
      console.warn("[push] schedule-batch partial failure", failed.slice(0, 8));
    }

    // cancel が予約リクエストより後なら、書いた行を必ず捨てる（速攻 cancel 欠報防止）
    const byGroup = new Map<string, string[]>();
    for (const item of items) {
      const list = byGroup.get(item.groupKey) ?? [];
      list.push(item.dedupeKey);
      byGroup.set(item.groupKey, list);
    }
    let cancelledDuring = false;
    for (const [groupKey, keys] of byGroup) {
      if (wasCancelledAfter(groupKey, startedAtMs)) {
        cancelledDuring = true;
        await discardWritesIfCancelledDuringSchedule(
          groupKey,
          keys,
          startedAtMs
        );
      }
    }
    if (cancelledDuring) {
      return {
        ok: false,
        okCount: 0,
        total: items.length,
        okDedupeKeys: [],
        coveredDedupeKeys: [],
      };
    }

    return {
      ok: Boolean(data.ok) && okCount === total,
      okCount,
      total,
      okDedupeKeys,
      coveredDedupeKeys,
    };
  } catch (error) {
    if (isFreeTimeBatch) {
      const { emitFreeTimePushDebugBeacon } = await import(
        "@/lib/push/debugBeacon"
      );
      emitFreeTimePushDebugBeacon("schedule-batch-result", {
        url: "/api/push/schedule-batch",
        method: "POST",
        groupKey: "v4-free-time",
        networkError: true,
        ok: false,
        itemCount: items.length,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
    console.warn("[push] schedule-batch network error", error);
    return {
      ok: false,
      okCount: 0,
      total: items.length,
      okDedupeKeys: [],
      coveredDedupeKeys: [],
    };
  }
}

/**
 * グループ cancel 時刻。schedule 開始後に cancel されたら書いた pending を捨てる。
 * （自由時間・予約の速攻 cancel で「消したのに届く」を防ぐ）
 *
 * H7: BroadcastChannel + localStorage でタブ横断共有（他タブ in-flight upsert も discard）
 */
const lastCancelAtByGroup = new Map<string, number>();
const CANCEL_FENCE_CHANNEL = "astrofocus:push-cancel-fence-v1";
const CANCEL_FENCE_STORAGE_PREFIX = "astrofocus:push-cancel-fence:";

function applyRemoteCancelFence(groupKey: string, atMs: number): void {
  if (!Number.isFinite(atMs) || atMs <= 0) return;
  const prev = lastCancelAtByGroup.get(groupKey) ?? 0;
  if (atMs > prev) lastCancelAtByGroup.set(groupKey, atMs);
}

function broadcastCancelFence(groupKey: string, atMs: number): void {
  if (typeof window === "undefined") return;
  try {
    const payload = JSON.stringify({ groupKey, atMs });
    localStorage.setItem(`${CANCEL_FENCE_STORAGE_PREFIX}${groupKey}`, payload);
    // storage イベントは同一タブでは発火しないので BC も併用
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(CANCEL_FENCE_CHANNEL);
      bc.postMessage({ groupKey, atMs });
      bc.close();
    }
  } catch {
    /* ignore */
  }
}

function initCancelFenceCrossTab(): void {
  if (typeof window === "undefined") return;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(CANCEL_FENCE_CHANNEL);
      bc.onmessage = (ev) => {
        const data = ev.data as { groupKey?: string; atMs?: number } | null;
        if (data?.groupKey != null && typeof data.atMs === "number") {
          applyRemoteCancelFence(data.groupKey, data.atMs);
        }
      };
    }
    window.addEventListener("storage", (ev) => {
      if (!ev.key?.startsWith(CANCEL_FENCE_STORAGE_PREFIX) || !ev.newValue) {
        return;
      }
      try {
        const parsed = JSON.parse(ev.newValue) as {
          groupKey?: string;
          atMs?: number;
        };
        if (parsed.groupKey != null && typeof parsed.atMs === "number") {
          applyRemoteCancelFence(parsed.groupKey, parsed.atMs);
        }
      } catch {
        /* ignore */
      }
    });
  } catch {
    /* ignore */
  }
}

initCancelFenceCrossTab();

function markGroupCancelled(groupKey: string, atMs = Date.now()): void {
  const prev = lastCancelAtByGroup.get(groupKey) ?? 0;
  if (atMs > prev) {
    lastCancelAtByGroup.set(groupKey, atMs);
    broadcastCancelFence(groupKey, atMs);
  }
}

function wasCancelledAfter(groupKey: string, startedAtMs: number): boolean {
  const groupAt = lastCancelAtByGroup.get(groupKey) ?? 0;
  const allAt = lastCancelAtByGroup.get("*") ?? 0;
  return Math.max(groupAt, allAt) > startedAtMs;
}

/**
 * cancel 中の in-flight 書き込みを捨てる。
 * H8: cancel 失敗を破棄成功扱いにしない（失敗時は false → 呼び出し側で schedule 失敗扱いを維持しつつ再試行）。
 * 呼び出し側は wasCancelledAfter のとき schedule を成功にしないこと。
 */
async function discardWritesIfCancelledDuringSchedule(
  groupKey: string,
  dedupeKeys: string[],
  startedAtMs: number
): Promise<boolean> {
  if (!wasCancelledAfter(groupKey, startedAtMs)) return false;
  if (dedupeKeys.length === 0) return true;
  console.warn("[push] discard in-flight schedule after cancel", {
    groupKey,
    dedupeKeyCount: dedupeKeys.length,
  });
  const ok = await cancelServerPushRequest({
    groupKey,
    reason: "discard-inflight-after-cancel",
    dedupeKeys,
  });
  if (ok) return true;
  // 1 回再試行
  const retry = await cancelServerPushRequest({
    groupKey,
    reason: "discard-inflight-after-cancel-retry",
    dedupeKeys,
  });
  if (!retry) {
    console.warn("[push] discard in-flight schedule cancel failed", {
      groupKey,
      dedupeKeyCount: dedupeKeys.length,
    });
  }
  return retry;
}

export async function cancelServerPushGroup(
  groupKey: string,
  reason = "unspecified",
  options?: { fence?: boolean; purge?: boolean }
): Promise<boolean> {
  return cancelServerPushRequest({
    groupKey,
    reason,
    fence: options?.fence,
    purge: options?.purge,
  });
}

/** 危機など: pending/cancelled 行を DELETE して無かったことにする */
export async function purgeServerPushGroup(
  groupKey: string,
  reason = "purge"
): Promise<boolean> {
  return cancelServerPushRequest({
    groupKey,
    reason,
    fence: true,
    purge: true,
  });
}

/** pending の特定 kind だけ cancel（旧 soft / 廃止段の掃除など） */
export async function cancelServerPushKinds(
  groupKey: string,
  kinds: string[],
  reason = "unspecified",
  options?: { fence?: boolean }
): Promise<boolean> {
  if (kinds.length === 0) return true;
  return cancelServerPushRequest({
    groupKey,
    reason,
    kinds,
    fence: options?.fence,
  });
}

/**
 * stale sync が書き込んだ自分の dedupe だけ消す。
 * fence:false — 新しい fireAt の in-flight schedule を discard しない。
 */
export async function cancelServerPushDedupeKeys(
  groupKey: string,
  dedupeKeys: string[],
  reason = "stale-sync-own-keys",
  options?: { fence?: boolean }
): Promise<boolean> {
  if (dedupeKeys.length === 0) return true;
  return cancelServerPushRequest({
    groupKey,
    reason,
    dedupeKeys,
    fence: options?.fence === true ? true : false,
  });
}

async function cancelServerPushRequest(body: {
  groupKey: string;
  reason: string;
  kinds?: string[];
  dedupeKeys?: string[];
  /** false なら rewrite 前の掃除用。in-flight schedule を discard しない */
  fence?: boolean;
  /** true なら pending/cancelled を DELETE（積み上げない） */
  purge?: boolean;
}): Promise<boolean> {
  if (!isServerPushAllowed()) return true;
  const { groupKey, reason } = body;
  const useFence = body.fence !== false;
  const purge = body.purge === true;
  // schedule より先に印を付け、並行 upsert を discard できるようにする
  if (useFence) markGroupCancelled(groupKey);
  try {
    const needsServerFence =
      isFencedPushGroup(groupKey) || groupKey === "*";
    const fenceGroup = groupKey === "*" ? "v4-crisis-extend" : groupKey;
    // intent の新規発行は desire/cancel の呼び出し側（beginFenceIntent）。
    // ここで勝手に rotate すると set→直後 schedule が intent_already_applied になる。
    if (needsServerFence) {
      // clear / cancel_all は都度新しい intent（schedule の intent と共有しない）
      beginFenceIntent(fenceGroup);
    }
    const fenceFields = needsServerFence
      ? attachFenceFields(fenceGroup, {
          operationType: groupKey === "*" ? "cancel_all_group" : "clear",
        })
      : {};
    if ("error" in fenceFields && fenceFields.error) {
      console.warn(`[push] cancel fence error group=${groupKey}`, fenceFields.error);
      return false;
    }
    const res = await fetch("/api/push/cancel", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupKey: body.groupKey,
        reason: body.reason,
        kinds: body.kinds,
        dedupeKeys: body.dedupeKeys,
        purge,
        ...fenceFields,
        operationType:
          groupKey === "*"
            ? "cancel_all_group"
            : (fenceFields as { operationType?: string }).operationType ??
              "clear",
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      updatedCount?: number;
      reason?: string;
      cancelledAt?: string;
      purged?: boolean;
      revision?: string;
      content_seq?: string;
      desired_hash?: string;
      cancel_epoch?: string;
    };
    if (needsServerFence) {
      ingestFenceResponse(fenceGroup, data as Record<string, unknown>, res.status);
    }
    if (!res.ok) {
      console.warn(
        `[push] cancel failed group=${groupKey} reason=${reason} status=${res.status}`
      );
      return false;
    }
    const serverAt = data.cancelledAt ? Date.parse(data.cancelledAt) : NaN;
    if (useFence && Number.isFinite(serverAt)) {
      markGroupCancelled(groupKey, serverAt);
    }
    console.info("[push] cancel ok", {
      groupKey,
      reason,
      fence: useFence,
      purge,
      kinds: body.kinds ?? null,
      dedupeKeys: body.dedupeKeys?.length ?? null,
      updatedCount: data.updatedCount ?? null,
      revision: data.revision ?? null,
    });
    return true;
  } catch (error) {
    console.warn(
      `[push] cancel network error group=${groupKey} reason=${reason}`,
      error
    );
    return false;
  }
}

/**
 * cancel 直後の in-flight upsert を追撃で消す。
 * stillCancelled() が false なら（再予約済み）sweep しない。
 */
export function schedulePostCancelSweep(
  groupKey: string,
  stillCancelled: () => boolean,
  reason = "post-cancel-sweep",
  delaysMs: readonly number[] = [0, 500, 2000],
  options?: { purge?: boolean }
): void {
  if (typeof window === "undefined") return;
  if (!isServerPushAllowed()) return;
  const purge = options?.purge === true;
  for (const delay of delaysMs) {
    window.setTimeout(() => {
      if (!stillCancelled()) return;
      void cancelServerPushGroup(groupKey, reason, { purge });
    }, delay);
  }
}

/** ログイン中ユーザーの pending を全グループキャンセル（サインアウト前など） */
export async function cancelAllServerPushGroups(
  reason = "cancel-all"
): Promise<boolean> {
  if (!isServerPushAllowed()) return true;
  markGroupCancelled("*");
  try {
    const res = await fetch("/api/push/cancel", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "*", reason }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      updatedCount?: number;
      cancelledAt?: string;
    };
    if (!res.ok) {
      console.warn(`[push] cancel-all failed status=${res.status}`);
      return false;
    }
    const serverAt = data.cancelledAt ? Date.parse(data.cancelledAt) : NaN;
    if (Number.isFinite(serverAt)) markGroupCancelled("*", serverAt);
    console.info("[push] cancel-all ok", {
      updatedCount: data.updatedCount ?? null,
      reason,
    });
    return true;
  } catch (error) {
    console.warn("[push] cancel-all network error", error);
    return false;
  }
}

export async function sendTestPush(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isServerPushAllowed()) {
    return { ok: false, error: "signed_in_required" };
  }
  try {
    const res = await fetch("/api/push/test", {
      method: "POST",
      credentials: "same-origin",
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      removed?: number;
      sent?: number;
    };
    if (!res.ok) {
      if ((data.removed ?? 0) > 0 || res.status === 400) {
        clearPushSubscriptionTrusted();
      }
      return { ok: false, error: data.error ?? `HTTP ${res.status}` };
    }
    if (data.ok) {
      try {
        const reg =
          (await navigator.serviceWorker.getRegistration("/")) ??
          (await navigator.serviceWorker.getRegistration());
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub?.endpoint) {
          markPushSubscriptionTrusted(sub.endpoint);
        }
      } catch {
        /* ignore */
      }
      return { ok: true };
    }
    if ((data.removed ?? 0) > 0 && (data.sent ?? 0) === 0) {
      clearPushSubscriptionTrusted();
    }
    return { ok: false, error: data.error };
  } catch {
    return { ok: false, error: "network" };
  }
}
