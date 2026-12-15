/**
 * Push 購読 trust / FG mute の純ロジック（C5）。
 * 「購読オブジェクトがある」と「最近配信可能と検証された」を分離する。
 */

export const PUSH_TRUST_TTL_MS = 24 * 60 * 60 * 1000;
/** recover 連打で probe を飛ばしすぎない間隔 */
export const PUSH_VALIDATE_MIN_INTERVAL_MS = 60_000;

export type PushValidationStatus = "alive" | "gone" | "unknown" | "no-sub";

export function isTrustedEndpointFresh(input: {
  endpoint: string;
  trustedEndpoint: string | null | undefined;
  trustedAtMs: number | null | undefined;
  nowMs?: number;
  ttlMs?: number;
  /** TTL 内でも gone 確定した endpoint は信頼しない */
  invalidatedEndpoint?: string | null;
}): boolean {
  const now = input.nowMs ?? Date.now();
  const ttl = input.ttlMs ?? PUSH_TRUST_TTL_MS;
  if (
    input.invalidatedEndpoint &&
    input.invalidatedEndpoint === input.endpoint
  ) {
    return false;
  }
  if (input.trustedEndpoint !== input.endpoint) return false;
  const at = input.trustedAtMs;
  if (at == null || !Number.isFinite(at) || at <= 0) return false;
  return now - at <= ttl;
}

/**
 * FG ラダー／危機を黙らせるか。
 * 購読オブジェクトがあるだけでは true にしない。
 * 直近検証で alive の trusted のみ。
 */
export function shouldMuteForegroundFromTrust(input: {
  hasSubscription: boolean;
  endpoint: string | null | undefined;
  trustedEndpoint: string | null | undefined;
  trustedAtMs: number | null | undefined;
  nowMs?: number;
  ttlMs?: number;
  invalidatedEndpoint?: string | null;
}): boolean {
  if (!input.hasSubscription) return false;
  if (!input.endpoint) return false;
  return isTrustedEndpointFresh({
    endpoint: input.endpoint,
    trustedEndpoint: input.trustedEndpoint,
    trustedAtMs: input.trustedAtMs,
    nowMs: input.nowMs,
    ttlMs: input.ttlMs,
    invalidatedEndpoint: input.invalidatedEndpoint,
  });
}

/**
 * ensure の TTL 短絡で DB 再 upsert してよいか。
 * trust だけに頼る再 upsert は gone 後のゾンビ復活を招く → 禁止。
 */
export function shouldPersistOnTtlShortCircuit(): boolean {
  return false;
}

/**
 * recover 時に validate を走らせるか。
 * TTL があっても recover ではスキップ完了にしない（間隔内は再利用）。
 */
export function shouldValidateOnRecover(input: {
  force?: boolean;
  lastValidateAtMs: number | null | undefined;
  nowMs?: number;
  minIntervalMs?: number;
}): { run: boolean; reason: "force" | "interval-elapsed" | "reuse-recent" } {
  if (input.force) return { run: true, reason: "force" };
  const now = input.nowMs ?? Date.now();
  const min = input.minIntervalMs ?? PUSH_VALIDATE_MIN_INTERVAL_MS;
  const last = input.lastValidateAtMs;
  if (last == null || !Number.isFinite(last) || now - last >= min) {
    return { run: true, reason: "interval-elapsed" };
  }
  return { run: false, reason: "reuse-recent" };
}

/**
 * validate 結果後の trust 操作。
 * gone → 解除。alive → 信頼。unknown → 解除（FG fallback を残す）。
 */
export function trustActionAfterValidation(
  status: PushValidationStatus
): "mark-trusted" | "clear-trusted" | "noop" {
  if (status === "alive") return "mark-trusted";
  if (status === "gone" || status === "unknown" || status === "no-sub") {
    return "clear-trusted";
  }
  return "noop";
}

/**
 * gone 確定後にすぐ同じ endpoint を無限再登録しない。
 * subscribeFresh は「一度だけ」許可（呼び出し側がカウンタ管理）。
 */
export function shouldAllowResubscribeAfterGone(input: {
  consecutiveGoneResubscribes: number;
  max?: number;
}): boolean {
  const max = input.max ?? 1;
  return input.consecutiveGoneResubscribes < max;
}
