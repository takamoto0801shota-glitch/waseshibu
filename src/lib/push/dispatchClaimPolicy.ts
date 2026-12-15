/**
 * H11: scheduled_pushes の bounded at-least-once claim 方針（純関数）。
 *
 * 保証しないこと: exactly-once / Push サービス受理後の端末到達。
 * 保証すること: 同時 claim の排他（token）、成功後の failed 禁止、試行上限 3。
 */

/** 1 通知あたりの送信試行上限（claim 回数ではない） */
export const DISPATCH_MAX_SEND_ATTEMPTS = 3;

/**
 * claim lease（ms）。
 *
 * 根拠:
 * - push-poller の 1 dispatch HTTP タイムアウト: 20s
 * - 1 job: 複数購読への webpush + miss-recovery(2×150ms) + mark-sent 再試行
 * - cron 間隔 ~60s → lease はそれ未満だと同一 cron 周期内で回収しやすい
 * - 長すぎると死んだ sending が滞留する
 *
 * → 45s（poller タイムアウトより長く、典型 cron より短い）
 */
export const DISPATCH_CLAIM_LEASE_MS = 45_000;

export type ScheduledPushStatus =
  | "pending"
  | "sending"
  | "sent"
  | "cancelled"
  | "failed"
  /** 送信結果不明のまま試行上限到達（明確な送信失敗の failed と区別） */
  | "exhausted";

export type ClaimRow = {
  id: string;
  status: ScheduledPushStatus;
  claim_token: string | null;
  lease_until: number | null;
  attempt_count: number;
  updated_at: number;
};

/**
 * sending なら lease_until 必須（DB CHECK と一致）。
 * pending/sent/… では lease は null でよい。
 */
export function isValidLeaseForStatus(
  status: ScheduledPushStatus,
  leaseUntil: number | null
): boolean {
  if (status === "sending") return leaseUntil != null;
  return true;
}

export function isClaimableStatus(
  row: Pick<ClaimRow, "status" | "lease_until">,
  nowMs: number
): boolean {
  if (row.status === "pending") return true;
  if (row.status === "sending") {
    // lease_until IS NULL は異常データ。永久残留させず reclaim 可能にする
    if (row.lease_until == null) return true;
    if (row.lease_until < nowMs) return true;
  }
  return false;
}

/** due 抽出対象か（pending、または lease 切れ sending） */
export function isDueClaimCandidate(
  row: Pick<ClaimRow, "status" | "lease_until">,
  nowMs: number
): boolean {
  return isClaimableStatus(row, nowMs);
}

export type ClaimResult =
  | { ok: true; row: ClaimRow }
  | { ok: false; reason: "not-claimable" | "lost-race" };

/**
 * claim_scheduled_push の RPC 戻り値を採用してよいか。
 *
 * PostgREST は UPDATE 0件時に「全フィールド NULL の object」を返すことがある。
 * truthy だけでは成功にしない。自 token 付き sending のみ成功。
 */
export function acceptClaimRpcRow(
  row: { status?: string | null; claim_token?: string | null } | null | undefined,
  expectedToken: string
): boolean {
  if (row == null || typeof row !== "object") return false;
  if (expectedToken == null || expectedToken === "") return false;
  return row.status === "sending" && row.claim_token === expectedToken;
}

/**
 * 原子的 claim の決定（DB は WHERE で同様に実装）。
 * 成功時: status=sending, 新 token, lease, attempt は増やさない。
 */
export function applyAtomicClaim(
  row: ClaimRow,
  input: { token: string; leaseMs: number; nowMs: number }
): ClaimResult {
  if (!isClaimableStatus(row, input.nowMs)) {
    return { ok: false, reason: "not-claimable" };
  }
  return {
    ok: true,
    row: {
      ...row,
      status: "sending",
      claim_token: input.token,
      lease_until: input.nowMs + input.leaseMs,
      updated_at: input.nowMs,
    },
  };
}

export type BeginAttemptResult =
  | { ok: true; attempt_count: number; row: ClaimRow }
  | { ok: false; reason: "token-mismatch" | "not-sending" | "max-attempts" };

/**
 * 実際に Push を送り始める直前。attempt_count を +1。
 * claim だけでは増やさない（DB 障害で未送信の claim を試行に数えない）。
 */
export function beginSendAttempt(
  row: ClaimRow,
  token: string,
  nowMs: number,
  maxAttempts = DISPATCH_MAX_SEND_ATTEMPTS
): BeginAttemptResult {
  if (row.status !== "sending") {
    return { ok: false, reason: "not-sending" };
  }
  if (row.claim_token !== token) {
    return { ok: false, reason: "token-mismatch" };
  }
  if (row.attempt_count >= maxAttempts) {
    return { ok: false, reason: "max-attempts" };
  }
  const next = row.attempt_count + 1;
  return {
    ok: true,
    attempt_count: next,
    row: {
      ...row,
      attempt_count: next,
      updated_at: nowMs,
    },
  };
}

export type CompleteResult =
  | { ok: true; row: ClaimRow }
  | { ok: false; reason: "token-mismatch" | "not-sending" };

/** Push 成功確定 → sent。成功後に failed/exhausted へは遷移させない。 */
export function completeSent(
  row: ClaimRow,
  token: string,
  nowMs: number
): CompleteResult {
  if (row.status !== "sending") {
    return { ok: false, reason: "not-sending" };
  }
  if (row.claim_token !== token) {
    return { ok: false, reason: "token-mismatch" };
  }
  return {
    ok: true,
    row: {
      ...row,
      status: "sent",
      claim_token: null,
      lease_until: null,
      updated_at: nowMs,
    },
  };
}

/** 明確な送信失敗・窓内 → pending に戻して再試行可能に */
export function releaseForRetry(
  row: ClaimRow,
  token: string,
  nowMs: number
): CompleteResult {
  if (row.status !== "sending") {
    return { ok: false, reason: "not-sending" };
  }
  if (row.claim_token !== token) {
    return { ok: false, reason: "token-mismatch" };
  }
  return {
    ok: true,
    row: {
      ...row,
      status: "pending",
      claim_token: null,
      lease_until: null,
      updated_at: nowMs,
    },
  };
}

/** 明確な送信失敗・終端 */
export function completeFailed(
  row: ClaimRow,
  token: string,
  nowMs: number
): CompleteResult {
  if (row.status !== "sending") {
    return { ok: false, reason: "not-sending" };
  }
  if (row.claim_token !== token) {
    return { ok: false, reason: "token-mismatch" };
  }
  return {
    ok: true,
    row: {
      ...row,
      status: "failed",
      claim_token: null,
      lease_until: null,
      updated_at: nowMs,
    },
  };
}

/** 結果不明のまま上限到達 */
export function completeExhausted(
  row: ClaimRow,
  token: string,
  nowMs: number
): CompleteResult {
  if (row.status !== "sending") {
    return { ok: false, reason: "not-sending" };
  }
  if (row.claim_token !== token) {
    return { ok: false, reason: "token-mismatch" };
  }
  return {
    ok: true,
    row: {
      ...row,
      status: "exhausted",
      claim_token: null,
      lease_until: null,
      updated_at: nowMs,
    },
  };
}

/**
 * 送信後の完了方針（成功確認済みを failed にしない）。
 * unknown は lease 切れ再 claim 側で扱う（ここでは成功/明確失敗のみ）。
 */
export function resolveClaimedJobCompletion(input: {
  pushOk: boolean;
  isExpired: boolean;
  attemptCount: number;
  maxAttempts?: number;
}): "mark-sent" | "retry-pending" | "mark-failed" | "mark-exhausted" {
  const max = input.maxAttempts ?? DISPATCH_MAX_SEND_ATTEMPTS;
  if (input.pushOk) return "mark-sent";
  if (input.attemptCount >= max) {
    // 明確な失敗で上限 → failed。不明は呼び出し側が exhausted を選ぶ
    return "mark-failed";
  }
  if (input.isExpired) return "mark-failed";
  return "retry-pending";
}
