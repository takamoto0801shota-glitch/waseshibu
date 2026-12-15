/** Push dispatch の生存確認（同一 Node プロセス内） */

let lastDispatchAtMs = 0;
let lastPollerDispatchAtMs = 0;
let lastDispatchDue = 0;
let lastSuccessAtMs = 0;
let lastFailureAtMs = 0;
let lastFailureKind: string | null = null;
let lastFailureMessage: string | null = null;
let consecutiveFailures = 0;
let lastStats: {
  due: number;
  sent: number;
  failed: number;
  exhausted: number;
  retried: number;
  deferred: number;
} | null = null;
const bootAtMs = Date.now();

/** poller が正常に叩けているかの猶予（cron 単独では ok にしない） */
export const PUSH_DISPATCH_STALE_MS = 45_000;
export const PUSH_DISPATCH_BOOT_GRACE_MS = 90_000;

export function markPushDispatchHeartbeat(
  dueCount: number,
  source: "poller" | "cron" | "unknown" = "unknown"
): void {
  // 互換: 旧「到達」心拍。成功判定には markPushDispatchSuccess を使う
  lastDispatchAtMs = Date.now();
  lastDispatchDue = dueCount;
  if (source === "poller") {
    lastPollerDispatchAtMs = Date.now();
  }
}

export function markPushDispatchSuccess(opts: {
  dueCount: number;
  source: "poller" | "cron" | "unknown";
  sent?: number;
  failed?: number;
  exhausted?: number;
  retried?: number;
  deferred?: number;
}): void {
  const now = Date.now();
  lastDispatchAtMs = now;
  lastSuccessAtMs = now;
  lastDispatchDue = opts.dueCount;
  consecutiveFailures = 0;
  lastFailureKind = null;
  lastFailureMessage = null;
  lastStats = {
    due: opts.dueCount,
    sent: opts.sent ?? 0,
    failed: opts.failed ?? 0,
    exhausted: opts.exhausted ?? 0,
    retried: opts.retried ?? 0,
    deferred: opts.deferred ?? 0,
  };
  if (opts.source === "poller") {
    lastPollerDispatchAtMs = now;
  }
}

export function markPushDispatchFailure(opts: {
  source: "poller" | "cron" | "unknown";
  kind: string;
  message?: string | null;
  dueCount?: number;
}): void {
  const now = Date.now();
  lastDispatchAtMs = now;
  lastFailureAtMs = now;
  consecutiveFailures += 1;
  lastFailureKind = opts.kind;
  // 秘密・接続文字列を載せない（呼び出し側で短くする）
  lastFailureMessage = opts.message ? String(opts.message).slice(0, 180) : null;
  if (opts.dueCount != null) lastDispatchDue = opts.dueCount;
  if (opts.source === "poller") {
    lastPollerDispatchAtMs = now;
  }
}

export function getPushDispatchHeartbeat(): {
  lastDispatchAtMs: number;
  lastPollerDispatchAtMs: number;
  lastDispatchDue: number;
  lastSuccessAtMs: number;
  lastFailureAtMs: number;
  lastFailureKind: string | null;
  lastFailureMessage: string | null;
  consecutiveFailures: number;
  lastStats: {
    due: number;
    sent: number;
    failed: number;
    exhausted: number;
    retried: number;
    deferred: number;
  } | null;
  bootAtMs: number;
  /** 起動直後の猶予中は true */
  inBootGrace: boolean;
  /** 成功心拍が古すぎる／一度も成功していない */
  stale: boolean;
  ok: boolean;
} {
  const now = Date.now();
  const inBootGrace = now - bootAtMs < PUSH_DISPATCH_BOOT_GRACE_MS;
  const successAt = lastSuccessAtMs;
  const stale =
    successAt === 0
      ? !inBootGrace
      : now - successAt > PUSH_DISPATCH_STALE_MS;
  return {
    lastDispatchAtMs,
    lastPollerDispatchAtMs,
    lastDispatchDue,
    lastSuccessAtMs,
    lastFailureAtMs,
    lastFailureKind,
    lastFailureMessage,
    consecutiveFailures,
    lastStats,
    bootAtMs,
    inBootGrace,
    stale,
    ok: !stale,
  };
}
