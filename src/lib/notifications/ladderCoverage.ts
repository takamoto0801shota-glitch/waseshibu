/**
 * ラダー必須段のカバー判定。
 * backup / soft 成功だけでは本命カバーにしない（本命欠報＋偽成功を防ぐ）。
 */

/** free-time dedupeKey: `v4-free-time:{dedupe|dedupe-backup|dedupe-soft}:{endsAt}` */
export function freeTimePrimaryDedupeFromKey(dedupeKey: string): string | null {
  const parts = dedupeKey.split(":");
  const raw = parts[1] ?? "";
  if (!raw || raw.includes("soft") || raw.endsWith("-backup")) return null;
  return raw;
}

/** study-pickup dedupeKey: `v4-study-pickup:{kind}:{fireAt}` */
export function studyPickupPrimaryKindFromKey(dedupeKey: string): string | null {
  const kind = dedupeKey.split(":")[1] ?? "";
  if (!kind || kind.includes("soft") || kind.endsWith("_backup")) return null;
  return kind;
}

/** crisis dedupe slot: primary 本命のみ（primary-backup は必須カバーにしない） */
export function crisisPrimarySlotFromKey(
  dedupeKey: string,
  groupPrefix: string
): string | null {
  const rest = dedupeKey.startsWith(groupPrefix)
    ? dedupeKey.slice(groupPrefix.length)
    : dedupeKey;
  const slot = rest.includes(":")
    ? rest.slice(0, rest.lastIndexOf(":"))
    : rest;
  if (slot === "primary") return "primary";
  if (slot === "primary-backup" || slot === "extend-recommend") return null;
  if (slot.includes("soft") || slot.endsWith("_backup") || slot.endsWith("-backup")) {
    return null;
  }
  return slot;
}
