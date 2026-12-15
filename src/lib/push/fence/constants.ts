/** Phase 1: サーバー fencing 対象 group（これ以外は旧経路） */
export const FENCED_PUSH_GROUP_KEYS = ["v4-crisis-extend"] as const;

export type FencedPushGroupKey = (typeof FENCED_PUSH_GROUP_KEYS)[number];

export const CRISIS_EXTEND_FENCE_GROUP = "v4-crisis-extend" as const;

export function isFencedPushGroup(groupKey: string): groupKey is FencedPushGroupKey {
  return (FENCED_PUSH_GROUP_KEYS as readonly string[]).includes(groupKey);
}

export type FenceOperationType =
  | "set"
  | "extend"
  | "replace"
  | "clear"
  | "cancel_all_group";

export type FenceIntentStatus = "applied" | "rejected_stale";
export type FenceOpStatus = "applied" | "rejected";
