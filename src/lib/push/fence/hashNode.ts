import { createHash } from "crypto";
import {
  canonicalDesiredJson,
  type CrisisExtendDesiredState,
} from "./desiredHash";
import type { FenceOperationType } from "./constants";

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function hashCrisisExtendDesired(
  desired: CrisisExtendDesiredState
): string {
  return sha256Hex(canonicalDesiredJson(desired));
}

export type FenceRequestHashInput = {
  groupKey: string;
  operationType: FenceOperationType;
  expectedRevision: string;
  /** 正規化済み payload オブジェクト（キー順は関数内で固定） */
  payload: unknown;
};

/** request_hash 用 canonical。expected_revision は十進文字列のまま。 */
export function canonicalRequestJson(input: FenceRequestHashInput): string {
  return JSON.stringify({
    expected_revision: String(input.expectedRevision),
    group_key: input.groupKey,
    operation_type: input.operationType,
    payload: input.payload,
  });
}

export function computeRequestHash(input: FenceRequestHashInput): string {
  return sha256Hex(canonicalRequestJson(input));
}

/** schedule items を hash 用に正規化 */
export function canonicalizeScheduleItems(
  items: Array<{
    kind: string;
    groupKey: string;
    dedupeKey: string;
    fireAt: number | string;
    title: string;
    body: string;
    url: string;
  }>
): unknown {
  return items
    .map((i) => ({
      body: i.body,
      dedupe_key: i.dedupeKey,
      fire_at_ms: String(Math.trunc(Number(i.fireAt))),
      group_key: i.groupKey,
      kind: i.kind,
      title: i.title,
      url: i.url,
    }))
    .sort((a, b) => a.dedupe_key.localeCompare(b.dedupe_key));
}
