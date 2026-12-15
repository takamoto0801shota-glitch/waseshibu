/**
 * M4: 延長危機の desired / synced / イベント世代を分離する純ロジック。
 * - eventGeneration: 新規 desire・cancel・invalidate のみで進む
 * - syncAttemptId: 個々の同期試行（イベント世代は変えない）
 * 古い upsert 完了時は最新 desired に合わせて discard / purge を決める。
 */

export type CrisisExtendSyncSnapshot = {
  desiredFireAt: number | null;
  desiredReturnUrl: string | null;
  syncedFireAt: number | null;
  eventGeneration: number;
};

/** schedule 開始: desired を立て、synced を落とし、イベント世代だけ進める */
export function beginCrisisExtendDesire(input: {
  fireAt: number;
  returnUrl: string;
  prevEventGeneration: number;
}): {
  desiredFireAt: number;
  desiredReturnUrl: string;
  syncedFireAt: null;
  eventGeneration: number;
} {
  return {
    desiredFireAt: input.fireAt,
    desiredReturnUrl: input.returnUrl,
    syncedFireAt: null,
    eventGeneration: input.prevEventGeneration + 1,
  };
}

/** 同期試行 ID（イベント世代は触らない） */
export function nextCrisisExtendSyncAttemptId(prevAttemptId: number): number {
  return prevAttemptId + 1;
}

/** サーバ予約成功をローカル synced に反映してよいか（同一イベント世代のみ） */
export function markCrisisExtendSynced(input: {
  desiredFireAt: number;
  syncFireAt: number;
  syncEventGeneration: number;
  currentEventGeneration: number;
}): { ok: true; syncedFireAt: number } | { ok: false; reason: "stale-gen" | "fire-mismatch" } {
  if (input.syncEventGeneration !== input.currentEventGeneration) {
    return { ok: false, reason: "stale-gen" };
  }
  if (input.syncFireAt !== input.desiredFireAt) {
    return { ok: false, reason: "fire-mismatch" };
  }
  return { ok: true, syncedFireAt: input.desiredFireAt };
}

/** 予約失敗: desired は保持、synced は無し */
export function afterCrisisExtendScheduleFailure(snap: CrisisExtendSyncSnapshot): {
  keepDesired: boolean;
  syncedFireAt: null;
  needsResync: boolean;
} {
  const keepDesired =
    snap.desiredFireAt != null && Number.isFinite(snap.desiredFireAt);
  return {
    keepDesired,
    syncedFireAt: null,
    needsResync: keepDesired,
  };
}

/** resync でサーバ再試行してよいか */
export function shouldRetryCrisisExtendServerSync(snap: CrisisExtendSyncSnapshot): boolean {
  if (snap.desiredFireAt == null || !Number.isFinite(snap.desiredFireAt)) {
    return false;
  }
  if (snap.syncedFireAt == null) return true;
  return snap.syncedFireAt !== snap.desiredFireAt;
}

/** 明示 cancel: desired / synced を落としイベント世代を進める */
export function clearCrisisExtendDesire(prevEventGeneration: number): {
  desiredFireAt: null;
  desiredReturnUrl: null;
  syncedFireAt: null;
  eventGeneration: number;
} {
  return {
    desiredFireAt: null,
    desiredReturnUrl: null,
    syncedFireAt: null,
    eventGeneration: prevEventGeneration + 1,
  };
}

export type CrisisExtendStaleUpsertResolution =
  | { action: "commit-synced"; fireAt: number }
  | { action: "noop" }
  | {
      /** 古い fireAt の行だけ消す。新しい desired の行は触らない */
      action: "discard-stale-keys";
      removeFireAt: number;
    }
  | {
      /** cancel が勝った — グループを purge してキャンセルを維持 */
      action: "ensure-purged";
    };

/**
 * upsert 完了時点の整合。
 * 通信が「成功したように見えても」世代が変わっていれば commit しない。
 */
export function resolveCrisisExtendUpsertCompletion(input: {
  upsertEventGeneration: number;
  upsertFireAt: number;
  currentEventGeneration: number;
  currentDesiredFireAt: number | null;
}): CrisisExtendStaleUpsertResolution {
  const genMatches =
    input.upsertEventGeneration === input.currentEventGeneration;
  const desiredMatches =
    input.currentDesiredFireAt != null &&
    input.currentDesiredFireAt === input.upsertFireAt;

  if (genMatches && desiredMatches) {
    return { action: "commit-synced", fireAt: input.upsertFireAt };
  }

  // キャンセル（desired なし）が勝っている
  if (input.currentDesiredFireAt == null) {
    return { action: "ensure-purged" };
  }

  // 別イベントが最新 — 古い fireAt のキーだけ捨てる（新 desired は消さない）
  if (input.currentDesiredFireAt !== input.upsertFireAt) {
    return {
      action: "discard-stale-keys",
      removeFireAt: input.upsertFireAt,
    };
  }

  // 同 fireAt だが世代だけ進んだ（cancel→同刻再予約など）— 古い成功を採用せず、再 sync に任せる
  return {
    action: "discard-stale-keys",
    removeFireAt: input.upsertFireAt,
  };
}

/**
 * 直列キュー上で「この op を実行してよいか」（古い op が新イベントより後に走らないよう呼び出し側が直列化する前提の判定）。
 */
export function shouldApplyCrisisExtendServerOp(input: {
  opEventGeneration: number;
  currentEventGeneration: number;
  op: "upsert" | "purge";
}): boolean {
  if (input.op === "purge") {
    // purge は「その世代の cancel」として、現世代以上なら適用（同世代 cancel）
    return input.opEventGeneration <= input.currentEventGeneration;
  }
  // upsert は開始時世代がまだ最新のときだけ書く
  return input.opEventGeneration === input.currentEventGeneration;
}
