import type { FenceOperationType } from "./constants";

export type FenceBodyFields = {
  opId: string;
  intentId: string;
  operationType: FenceOperationType;
  expectedRevision: string;
  observedContentSeq: string;
  observedDesiredHash: string;
  nextDesired?: { fireAtMs: number; returnUrl: string } | null;
};

const OPS = new Set([
  "set",
  "extend",
  "replace",
  "clear",
  "cancel_all_group",
]);

export function parseFenceBodyFields(
  body: Record<string, unknown>
): { ok: true; fence: FenceBodyFields } | { ok: false; error: string } {
  const fence = (body.fence ?? body) as Record<string, unknown>;
  const opId = String(fence.opId ?? fence.op_id ?? "").trim();
  const intentId = String(fence.intentId ?? fence.intent_id ?? "").trim();
  const operationType = String(
    fence.operationType ?? fence.operation_type ?? ""
  ).trim() as FenceOperationType;
  const expectedRevision = String(
    fence.expectedRevision ?? fence.expected_revision ?? ""
  ).trim();
  const observedContentSeq = String(
    fence.observedContentSeq ?? fence.observed_content_seq ?? ""
  ).trim();
  const observedDesiredHash = String(
    fence.observedDesiredHash ?? fence.observed_desired_hash ?? ""
  ).trim();

  if (
    !opId ||
    !intentId ||
    !OPS.has(operationType) ||
    !expectedRevision ||
    !observedContentSeq ||
    !observedDesiredHash
  ) {
    return {
      ok: false,
      error:
        "fence 必須: opId / intentId / operationType / expectedRevision / observedContentSeq / observedDesiredHash",
    };
  }

  // revision を Number にしない（呼び出し側は文字列のまま）
  if (!/^-?\d+$/.test(expectedRevision) || !/^-?\d+$/.test(observedContentSeq)) {
    return { ok: false, error: "revision / content_seq は十進文字列である必要があります" };
  }

  let nextDesired: FenceBodyFields["nextDesired"];
  const rawDesired = fence.nextDesired ?? fence.next_desired ?? body.nextDesired;
  if (rawDesired && typeof rawDesired === "object") {
    const d = rawDesired as Record<string, unknown>;
    const fireRaw = d.fireAtMs ?? d.fire_at_ms;
    const returnUrl = String(d.returnUrl ?? d.return_url ?? "").trim();
    const fireAtMs =
      typeof fireRaw === "number"
        ? fireRaw
        : Number.parseInt(String(fireRaw ?? ""), 10);
    if (!Number.isFinite(fireAtMs) || !returnUrl) {
      return { ok: false, error: "nextDesired が無効です" };
    }
    nextDesired = { fireAtMs, returnUrl };
  }

  return {
    ok: true,
    fence: {
      opId,
      intentId,
      operationType,
      expectedRevision,
      observedContentSeq,
      observedDesiredHash,
      nextDesired,
    },
  };
}
