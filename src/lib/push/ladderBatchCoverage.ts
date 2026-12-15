/**
 * ラダー予約の「書き込み成功」と「スロット充足（カバレッジ）」を分離する。
 *
 * - ok:true → 充足（従来どおり）
 * - already-sent-other-fire → 同一イベント・同一 dedupe・同一 group のときだけ
 *   「送信済みなので再送不要」として充足。新しい fire_at の予約成功ではない。
 */

export type LadderBatchItemRef = {
  dedupeKey: string;
  groupKey: string;
};

export type LadderBatchResultRef = {
  dedupeKey: string;
  ok: boolean;
  skipped?: string;
  groupKey?: string;
};

/**
 * 同一イベントの sent 行に対する catch-up 再要求で返る other-fire を、
 * カバレッジ上の充足としてよいか。
 *
 * API が already-sent-other-fire を返す時点で DB 上は status=sent
 * （schedule-batch / schedule の分岐）。ここではクライアントが持つ
 * 「今の items」と結果の鍵一致で別イベント誤認を防ぐ。
 */
export function isSameEventSentOtherFireCoverage(
  item: LadderBatchItemRef,
  result: LadderBatchResultRef
): boolean {
  if (result.skipped !== "already-sent-other-fire") return false;
  if (result.dedupeKey !== item.dedupeKey) return false;
  if ((result.groupKey ?? "") !== item.groupKey) return false;
  return true;
}

/** items 順で、書き込み成功または同一イベント sent カバレッジの dedupe_key を集める */
export function collectLadderCoveredDedupeKeys(
  items: readonly LadderBatchItemRef[],
  results: readonly LadderBatchResultRef[]
): string[] {
  const byKey = new Map<string, LadderBatchResultRef>();
  for (const r of results) {
    byKey.set(r.dedupeKey, r);
  }
  const covered: string[] = [];
  for (const item of items) {
    const r = byKey.get(item.dedupeKey);
    if (!r) continue;
    if (r.ok) {
      covered.push(item.dedupeKey);
      continue;
    }
    if (isSameEventSentOtherFireCoverage(item, r)) {
      covered.push(item.dedupeKey);
    }
  }
  return covered;
}

/** 予定表 items がすべてカバレッジ充足か */
export function areAllLadderSlotsCovered(
  items: readonly LadderBatchItemRef[],
  coveredDedupeKeys: readonly string[]
): { ok: boolean; missing: string[] } {
  const okSet = new Set(coveredDedupeKeys);
  const missing = items
    .filter((i) => !okSet.has(i.dedupeKey))
    .map((i) => i.dedupeKey);
  return { ok: missing.length === 0, missing };
}

export type LadderBatchSlotRef = LadderBatchItemRef & { kind?: string };

/**
 * soft / soft_backup は任意スロット。
 * kind または dedupe 中段に "soft" を含むもの。
 */
export function isLadderSoftSlotItem(item: LadderBatchSlotRef): boolean {
  if (typeof item.kind === "string" && item.kind.includes("soft")) {
    return true;
  }
  const mid = item.dedupeKey.split(":")[1] ?? "";
  return mid.includes("soft");
}

/** 必須スロット（本命 / backup。soft 系を除く）だけが充足しているか */
export function areRequiredLadderSlotsCovered(
  items: readonly LadderBatchSlotRef[],
  coveredDedupeKeys: readonly string[]
): { ok: boolean; missing: string[] } {
  const required = items.filter((i) => !isLadderSoftSlotItem(i));
  return areAllLadderSlotsCovered(required, coveredDedupeKeys);
}

/** 任意 soft / soft_backup に未充足があるか（無い／全部充足なら false） */
export function areSoftLadderSlotsIncomplete(
  items: readonly LadderBatchSlotRef[],
  coveredDedupeKeys: readonly string[]
): boolean {
  const soft = items.filter((i) => isLadderSoftSlotItem(i));
  if (soft.length === 0) return false;
  return !areAllLadderSlotsCovered(soft, coveredDedupeKeys).ok;
}
