const STORAGE_PREFIX = "af-notify-variant:";
const lastVariantByGroup = new Map<string, string>();

function canUseSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof sessionStorage !== "undefined";
}

function readLast(group: string): string | null {
  const mem = lastVariantByGroup.get(group);
  if (mem) return mem;
  if (!canUseSessionStorage()) return null;
  try {
    return sessionStorage.getItem(`${STORAGE_PREFIX}${group}`);
  } catch {
    return null;
  }
}

function writeLast(group: string, value: string): void {
  lastVariantByGroup.set(group, value);
  if (!canUseSessionStorage()) return;
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${group}`, value);
  } catch {
    /* ignore quota / private mode */
  }
}

/** 同一グループ内で直前と同じ variant が連続しないようランダムに選ぶ */
export function pickRandomVariant<T extends string>(
  items: readonly T[],
  group: string
): T {
  if (items.length === 0) {
    throw new Error(`pickRandomVariant: empty items (${group})`);
  }
  if (items.length === 1) {
    const only = items[0]!;
    writeLast(group, only);
    return only;
  }

  const last = readLast(group);
  const pool = last
    ? items.filter((item) => item !== last)
    : [...items];
  const candidates = pool.length > 0 ? pool : [...items];
  const picked = candidates[Math.floor(Math.random() * candidates.length)]!;
  writeLast(group, picked);
  return picked;
}
