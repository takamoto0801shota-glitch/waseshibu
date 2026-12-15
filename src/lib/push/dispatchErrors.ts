/**
 * Dispatch の DB / PostgREST 障害分類（秘密は含めない）。
 * H11 claim/lease スキーマ未適用を運用で見落とさないための最小分類。
 */

export type DispatchFailureKind =
  | "schema_mismatch"
  | "rpc_missing"
  | "db_query"
  | "unknown";

const SCHEMA_COLUMN_RE =
  /column\s+scheduled_pushes\.(attempt_count|lease_until|claim_token|last_attempt_at|last_error)\s+does\s+not\s+exist/i;

const RPC_MISSING_RE =
  /function\s+public\.(claim_scheduled_push|begin_scheduled_push_attempt|complete_scheduled_push_sent|release_scheduled_push_for_retry|complete_scheduled_push_failed|complete_scheduled_push_exhausted)/i;

export function classifyDispatchDbError(
  message: string | null | undefined
): DispatchFailureKind {
  const text = String(message ?? "");
  if (!text) return "unknown";
  if (SCHEMA_COLUMN_RE.test(text)) return "schema_mismatch";
  if (
    /could not find the function/i.test(text) ||
    /function .* does not exist/i.test(text) ||
    RPC_MISSING_RE.test(text)
  ) {
    return "rpc_missing";
  }
  if (/does not exist/i.test(text) && /scheduled_pushes/i.test(text)) {
    return "schema_mismatch";
  }
  return "db_query";
}

/** schema / RPC 欠落は再試行だけでは直らない運用障害 → 503 */
export function httpStatusForDispatchFailure(
  kind: DispatchFailureKind
): 500 | 503 {
  if (kind === "schema_mismatch" || kind === "rpc_missing") return 503;
  return 500;
}

export function recoveryHintForDispatchFailure(
  kind: DispatchFailureKind
): string | null {
  if (kind === "schema_mismatch" || kind === "rpc_missing") {
    return "Apply supabase/migrations/20260327120000_scheduled_pushes_claim_lease.sql on the production Supabase project (SQL Editor). push_schema.sql alone is not enough.";
  }
  return null;
}
