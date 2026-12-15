/**
 * Service Worker 通知表示の純ロジック（C4）。
 * public/sw.js と同じ規則を保つこと。
 *
 * 思想（全スロット同等）:
 * - main / backup / soft / soft_backup に表示優先度はない
 * - 別 kind の通知が届いたことを理由に、既存通知を close しない
 * - 表示 tag は kind ごとに安定（Date.now 一意化しない）
 * - 同一 kind の再送だけ同一 tag → OS／明示 close で差し替え（増殖防止）
 */

export type SwNotificationPayloadFields = {
  tag?: string;
  kind?: string;
  renotify?: boolean;
};

/** 予定表スロットの安定表示 tag */
export function resolveNotificationDisplayTag(
  input: SwNotificationPayloadFields
): string {
  const kind = typeof input.kind === "string" ? input.kind.trim() : "";
  if (kind.length > 0) {
    return `astrofocus-slot:${kind}`;
  }
  const tag = typeof input.tag === "string" ? input.tag.trim() : "";
  if (tag.length > 0) return tag;
  return "astrofocus-push";
}

/** payload の renotify を尊重（未指定時のみ true） */
export function resolveNotificationRenotify(
  renotify: boolean | undefined
): boolean {
  return typeof renotify === "boolean" ? renotify : true;
}

/**
 * 新通知表示前に close してよい既存通知。
 * 「同一 kind（同一予定表スロット）の再送」だけ。
 * soft と soft_backup は payload.tag が同じでも kind が違う → 互いに消さない。
 * logicalTag 一致だけでは閉じない（共有 tag による誤消を禁止）。
 */
export function selectNotificationsToCloseBeforeShow(
  existing: ReadonlyArray<{
    tag?: string;
    data?: { logicalTag?: string; kind?: string; slotId?: string } | null;
  }>,
  next: { displayTag: string; kind?: string; logicalTag?: string }
): number[] {
  const indexes: number[] = [];
  const kind = typeof next.kind === "string" ? next.kind.trim() : "";
  const recoverTag = `${next.displayTag}__recover`;
  for (let i = 0; i < existing.length; i += 1) {
    const n = existing[i]!;
    const tag = String(n.tag || "");
    const dataKind =
      n.data && typeof n.data.kind === "string" ? n.data.kind.trim() : "";

    // 同一表示 tag（または同スロット recover）
    if (tag === next.displayTag || tag === recoverTag) {
      indexes.push(i);
      continue;
    }
    // kind が取れるときだけ「同一スロット」とみなす
    if (kind && dataKind && dataKind === kind) {
      indexes.push(i);
      continue;
    }
    // 旧 unique-tag 残骸: kind 付き slot tag のみ（logicalTag# は共有されうるので使わない）
    if (kind && tag.startsWith(`astrofocus-slot:${kind}#`)) {
      indexes.push(i);
    }
  }
  return indexes;
}

/** show 失敗時に全自前通知を消すか → しない（予定表スロットを守る） */
export function shouldClearAllAstrofocusOnShowFailure(): boolean {
  return false;
}

/**
 * シナリオ検証用: 連続到着後に残る displayTag 集合。
 * 別 kind はすべて残す。同一 kind の再送だけ1枚に差し替え（優先順位ではない）。
 */
export function simulateVisibleDisplayTags(
  arrivals: ReadonlyArray<SwNotificationPayloadFields>
): string[] {
  const order: string[] = [];
  const byTag = new Map<string, true>();
  for (const a of arrivals) {
    const displayTag = resolveNotificationDisplayTag(a);
    if (!byTag.has(displayTag)) {
      order.push(displayTag);
      byTag.set(displayTag, true);
    }
  }
  return order;
}
