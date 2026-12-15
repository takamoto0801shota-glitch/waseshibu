/**
 * 最小 Push プローブ結果（プロセス内メモリ）。
 * Railway の単一インスタンス前提。スケールアウト時は共有 DB が必要。
 */

export type MinimalProbeSendResult = {
  ok: boolean;
  at: number;
  sent: number;
  error?: string;
  errors?: string[];
};

export type MinimalProbeRecord = {
  id: string;
  userId: string;
  createdAt: number;
  vapidOk: boolean;
  subscriptionCount: number;
  subscriptionInDb: boolean;
  fireAt: number;
  send: MinimalProbeSendResult | null;
};

const g = globalThis as typeof globalThis & {
  __astrofocusMinimalProbes?: Map<string, MinimalProbeRecord>;
};

function store(): Map<string, MinimalProbeRecord> {
  if (!g.__astrofocusMinimalProbes) {
    g.__astrofocusMinimalProbes = new Map();
  }
  return g.__astrofocusMinimalProbes;
}

export function createMinimalProbe(
  record: Omit<MinimalProbeRecord, "send">
): MinimalProbeRecord {
  const full: MinimalProbeRecord = { ...record, send: null };
  store().set(full.id, full);
  // 古いプローブを掃除（1時間）
  const cutoff = Date.now() - 60 * 60_000;
  for (const [id, row] of store()) {
    if (row.createdAt < cutoff) store().delete(id);
  }
  return full;
}

export function getMinimalProbe(
  id: string,
  userId: string
): MinimalProbeRecord | null {
  const row = store().get(id);
  if (!row || row.userId !== userId) return null;
  return row;
}

export function setMinimalProbeSend(
  id: string,
  userId: string,
  send: MinimalProbeSendResult
): MinimalProbeRecord | null {
  const row = store().get(id);
  if (!row || row.userId !== userId) return null;
  row.send = send;
  store().set(id, row);
  return row;
}
