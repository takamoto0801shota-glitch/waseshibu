import { EMPTY_DESIRED_HASH } from "./desiredHash";
import type { FenceOperationType } from "./constants";
import { isFencedPushGroup } from "./constants";

export type FenceClientSnapshot = {
  revision: string;
  contentSeq: string;
  desiredHash: string;
  desiredFireAtMs: string | null;
  cancelEpoch: string;
};

const snapshots = new Map<string, FenceClientSnapshot>();

/** intent / op は論理操作ごとにクライアントが保持 */
const activeIntentByGroup = new Map<string, string>();
const activeOpByGroup = new Map<string, string>();

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getFenceSnapshot(groupKey: string): FenceClientSnapshot {
  const existing = snapshots.get(groupKey);
  if (existing) return existing;
  const initial: FenceClientSnapshot = {
    revision: "0",
    contentSeq: "0",
    desiredHash: EMPTY_DESIRED_HASH,
    desiredFireAtMs: null,
    cancelEpoch: "0",
  };
  snapshots.set(groupKey, initial);
  return initial;
}

export function applyFenceSnapshotFromServer(
  groupKey: string,
  data: {
    revision?: string;
    content_seq?: string;
    contentSeq?: string;
    desired_hash?: string;
    desiredHash?: string;
    desired_fire_at_ms?: string | null;
    desiredFireAtMs?: string | null;
    cancel_epoch?: string;
    cancelEpoch?: string;
  }
): FenceClientSnapshot {
  const prev = getFenceSnapshot(groupKey);
  const next: FenceClientSnapshot = {
    revision:
      data.revision != null ? String(data.revision) : prev.revision,
    contentSeq: String(
      data.content_seq ?? data.contentSeq ?? prev.contentSeq
    ),
    desiredHash: String(
      data.desired_hash ?? data.desiredHash ?? prev.desiredHash
    ),
    desiredFireAtMs:
      data.desired_fire_at_ms !== undefined
        ? data.desired_fire_at_ms == null
          ? null
          : String(data.desired_fire_at_ms)
        : data.desiredFireAtMs !== undefined
          ? data.desiredFireAtMs == null
            ? null
            : String(data.desiredFireAtMs)
          : prev.desiredFireAtMs,
    cancelEpoch: String(
      data.cancel_epoch ?? data.cancelEpoch ?? prev.cancelEpoch
    ),
  };
  snapshots.set(groupKey, next);
  return next;
}

/** 新しい論理意思（desire / clear）開始時に呼ぶ */
export function beginFenceIntent(groupKey: string): string {
  const id = newId();
  activeIntentByGroup.set(groupKey, id);
  activeOpByGroup.set(groupKey, newId());
  return id;
}

export function beginFenceOp(groupKey: string): string {
  const id = newId();
  activeOpByGroup.set(groupKey, id);
  return id;
}

export function getFenceIntentId(groupKey: string): string {
  let id = activeIntentByGroup.get(groupKey);
  if (!id) {
    id = beginFenceIntent(groupKey);
  }
  return id;
}

export function getFenceOpId(groupKey: string): string {
  let id = activeOpByGroup.get(groupKey);
  if (!id) {
    id = beginFenceOp(groupKey);
  }
  return id;
}

/** 409 で intent 終端 → 必ず新しい intent+op */
export function rotateFenceIdsAfterReject(groupKey: string): void {
  beginFenceIntent(groupKey);
}

export function resolveCrisisExtendOperation(input: {
  nextFireAtMs: number;
}): FenceOperationType {
  const snap = getFenceSnapshot("v4-crisis-extend");
  if (snap.desiredFireAtMs == null) return "set";
  const cur = Number(snap.desiredFireAtMs);
  if (Number.isFinite(cur) && input.nextFireAtMs > cur) return "extend";
  return "replace";
}

export function buildFenceEnvelope(groupKey: string): {
  opId: string;
  intentId: string;
  expectedRevision: string;
  observedContentSeq: string;
  observedDesiredHash: string;
} | null {
  if (!isFencedPushGroup(groupKey)) return null;
  const snap = getFenceSnapshot(groupKey);
  return {
    opId: getFenceOpId(groupKey),
    intentId: getFenceIntentId(groupKey),
    expectedRevision: snap.revision,
    observedContentSeq: snap.contentSeq,
    observedDesiredHash: snap.desiredHash,
  };
}

/** テスト用リセット */
export function resetFenceClientStateForTests(): void {
  snapshots.clear();
  activeIntentByGroup.clear();
  activeOpByGroup.clear();
}
