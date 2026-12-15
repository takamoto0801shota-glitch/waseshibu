import type { SupabaseClient } from "@supabase/supabase-js";
import type { FenceOperationType } from "./constants";
import {
  canonicalizeScheduleItems,
  computeRequestHash,
} from "./hashNode";

export type FenceRpcScheduleItem = {
  kind: string;
  groupKey: string;
  dedupeKey: string;
  fireAt: number;
  title: string;
  body: string;
  url: string;
};

export type FenceRpcRequest = {
  groupKey: string;
  opId: string;
  intentId: string;
  operationType: FenceOperationType;
  expectedRevision: string;
  observedContentSeq: string;
  observedDesiredHash: string;
  nextDesired?: { fireAtMs: number; returnUrl: string } | null;
  items?: FenceRpcScheduleItem[];
  purge?: boolean;
  dedupeKeys?: string[] | null;
  kinds?: string[] | null;
};

export type FenceRpcResult = {
  ok: boolean;
  code?: string;
  revision?: string;
  content_seq?: string;
  desired_hash?: string;
  cancel_epoch?: string;
  desired_fire_at_ms?: string | null;
  desired_return_url?: string | null;
  updated_count?: number;
  idempotent?: boolean;
  intent_status?: string;
  error?: string;
};

function buildPayload(req: FenceRpcRequest): unknown {
  if (
    req.operationType === "clear" ||
    req.operationType === "cancel_all_group"
  ) {
    return {
      dedupe_keys: req.dedupeKeys ?? null,
      kinds: req.kinds ?? null,
      purge: req.purge === true,
    };
  }
  return {
    desired:
      req.nextDesired == null
        ? null
        : {
            fire_at_ms: String(Math.trunc(req.nextDesired.fireAtMs)),
            return_url: req.nextDesired.returnUrl,
          },
    items: canonicalizeScheduleItems(req.items ?? []),
  };
}

/** API → RPC。revision 系は十進文字列のまま扱う。 */
export async function applyPushGroupFenceOp(
  supabase: SupabaseClient,
  req: FenceRpcRequest
): Promise<FenceRpcResult> {
  const payload = buildPayload(req);
  const requestHash = computeRequestHash({
    groupKey: req.groupKey,
    operationType: req.operationType,
    expectedRevision: req.expectedRevision,
    payload,
  });

  const { data, error } = await supabase.rpc("apply_push_group_fence_op", {
    p_group_key: req.groupKey,
    p_op_id: req.opId,
    p_intent_id: req.intentId,
    p_operation_type: req.operationType,
    p_expected_revision: req.expectedRevision,
    p_request_hash: requestHash,
    p_observed_content_seq: req.observedContentSeq,
    p_observed_desired_hash: req.observedDesiredHash,
    p_payload: payload,
  });

  if (error) {
    return { ok: false, code: "rpc_error", error: error.message };
  }

  const row = (data ?? {}) as FenceRpcResult;
  return {
    ...row,
    revision: row.revision != null ? String(row.revision) : undefined,
    content_seq: row.content_seq != null ? String(row.content_seq) : undefined,
    cancel_epoch:
      row.cancel_epoch != null ? String(row.cancel_epoch) : undefined,
    desired_fire_at_ms:
      row.desired_fire_at_ms == null
        ? row.desired_fire_at_ms
        : String(row.desired_fire_at_ms),
  };
}

export function fenceHttpStatus(result: FenceRpcResult): number {
  if (result.ok) return 200;
  switch (result.code) {
    case "revision_mismatch":
    case "observed_hash_mismatch":
    case "observed_seq_mismatch":
    case "intent_reuse":
    case "intent_already_applied":
    case "op_payload_conflict":
      return 409;
    case "unauthorized":
      return 401;
    case "group_not_fenced":
    case "op_precondition":
    case "invalid":
      return 400;
    case "rpc_error":
      return 503;
    default:
      return 400;
  }
}
