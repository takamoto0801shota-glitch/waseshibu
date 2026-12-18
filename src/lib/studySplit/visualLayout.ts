/**
 * 予定表バーの視覚位置（px）。時間モデル（duration / fireAt）とは独立。
 * モーダル内 UI 状態専用。保存・通知には載せない。
 */

export function clampStudySplitVisualTop(
  topPx: number,
  listHeightPx: number,
  rowHeightPx: number
): number {
  const rowH = Math.max(1, rowHeightPx);
  const max = Math.max(0, listHeightPx - rowH);
  if (!Number.isFinite(topPx)) return 0;
  return Math.max(0, Math.min(max, topPx));
}

/**
 * 行 id 向けの視覚 top を埋める。
 * - 既存 id の位置は動かさない（他バー非連動）
 * - 新規 id だけ空きに置く（全新規ならレール内で均等）
 */
export function seedStudySplitVisualTops(
  rowIds: string[],
  existing: Record<string, number>,
  listHeightPx: number,
  rowHeightPx: number
): Record<string, number> {
  const rowH = Math.max(1, rowHeightPx);
  const next: Record<string, number> = {};

  for (const id of rowIds) {
    const prev = existing[id];
    if (prev != null && Number.isFinite(prev)) {
      next[id] = clampStudySplitVisualTop(prev, listHeightPx, rowH);
    }
  }

  const missing = rowIds.filter((id) => next[id] == null);
  if (missing.length === 0) return next;

  if (Object.keys(next).length === 0) {
    const n = rowIds.length;
    const usable = Math.max(0, listHeightPx - rowH);
    for (let i = 0; i < n; i += 1) {
      const id = rowIds[i]!;
      const raw =
        n === 1 ? usable * 0.12 : n === 2 ? (usable * i) / 1 : (usable * i) / (n - 1);
      next[id] = clampStudySplitVisualTop(raw, listHeightPx, rowH);
    }
    return next;
  }

  // 既存を動かさず、いちばん下の下に新規を積む
  let cursor = 0;
  for (const top of Object.values(next)) {
    cursor = Math.max(cursor, top + rowH);
  }
  const gap = Math.min(12, Math.max(4, rowH * 0.12));
  for (const id of missing) {
    next[id] = clampStudySplitVisualTop(cursor + gap, listHeightPx, rowH);
    cursor = next[id]! + rowH;
  }
  return next;
}

/** ドラッグ解放後の確定 top（入れ替え無しなら時間は触らない前提の視覚だけ） */
export function commitStudySplitVisualTop(
  currentTopPx: number,
  deltaYPx: number,
  listHeightPx: number,
  rowHeightPx: number
): number {
  return clampStudySplitVisualTop(
    currentTopPx + deltaYPx,
    listHeightPx,
    rowHeightPx
  );
}
