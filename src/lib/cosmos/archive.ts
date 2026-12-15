import { normalizeCosmosProgress } from "@/lib/cosmos/normalize";
import { mergeCosmosProgressPreferMax } from "@/lib/progressPersist";
import type { CosmosProgress } from "@/lib/cosmos/types";

const ARCHIVE_PREFIX = "astrofocus:cosmos-archive:v1:";

function archiveKey(uid: string): string {
  return `${ARCHIVE_PREFIX}${uid}`;
}

export type CosmosArchivePayload = {
  savedAt: number;
  cosmos: CosmosProgress;
};

/** 宇宙進捗を専用キーへ退避（UI オフ中も消えないよう二重保存） */
export function archiveCosmosProgress(
  uid: string,
  cosmos: CosmosProgress | null | undefined
): void {
  if (typeof window === "undefined" || !uid || !cosmos) return;
  try {
    const incoming = normalizeCosmosProgress(cosmos);
    const prev = loadArchivedCosmosProgress(uid);
    const merged = prev
      ? mergeCosmosProgressPreferMax(prev, incoming)
      : incoming;
    const payload: CosmosArchivePayload = {
      savedAt: Date.now(),
      cosmos: merged,
    };
    window.localStorage.setItem(archiveKey(uid), JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

export function loadArchivedCosmosProgress(uid: string): CosmosProgress | null {
  if (typeof window === "undefined" || !uid) return null;
  try {
    const raw = window.localStorage.getItem(archiveKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CosmosArchivePayload>;
    if (!parsed?.cosmos) return null;
    return normalizeCosmosProgress(parsed.cosmos);
  } catch {
    return null;
  }
}
