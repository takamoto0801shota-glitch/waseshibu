/**
 * M6: フォアグラウンド／SW 失敗の再同期要求ゲート。
 * running 中の要求は pending に畳み、完了後に追従実行する。
 * chain 上限で自動追従は止めるが、要求自体は deferred として保持し、
 * 次の外部トリガーで1回だけ再開する。
 */

export type ResyncRequestGate = {
  running: boolean;
  pending: boolean;
  pendingForceRefresh: boolean;
  /** 連続自動 drain 回数（外部 start 時に 0 に戻す） */
  chain: number;
};

export const RESYNC_REQUEST_MAX_CHAIN = 3;

export function createResyncRequestGate(): ResyncRequestGate {
  return {
    running: false,
    pending: false,
    pendingForceRefresh: false,
    chain: 0,
  };
}

export type ResyncRequestDecision =
  | { action: "start"; forceRefresh: boolean }
  | { action: "pend" };

/**
 * 再同期要求。
 * - running 中 → pending に畳む（force は OR）
 * - idle → start（deferred pending の force も引き継ぐ）
 */
export function requestResync(
  gate: ResyncRequestGate,
  forceRefresh = false
): ResyncRequestDecision {
  if (gate.running) {
    gate.pending = true;
    if (forceRefresh) gate.pendingForceRefresh = true;
    return { action: "pend" };
  }
  // 外部トリガー: deferred 分を消費して1回開始（chain リセット）
  const force = forceRefresh || gate.pendingForceRefresh;
  gate.pending = false;
  gate.pendingForceRefresh = false;
  gate.chain = 0;
  return { action: "start", forceRefresh: force };
}

export type ResyncFinishDecision =
  | { action: "idle" }
  | { action: "restart"; forceRefresh: boolean }
  | { action: "defer-pending"; forceRefresh: boolean };

/**
 * 1回の再同期完了後。
 * - pending かつ chain < max → 自動 restart
 * - pending かつ chain >= max → 自動実行せず pending を保持（次の外部 request で再開）
 */
export function finishResync(
  gate: ResyncRequestGate,
  lastForceRefresh: boolean,
  maxChain = RESYNC_REQUEST_MAX_CHAIN
): ResyncFinishDecision {
  gate.running = false;
  if (!gate.pending) {
    gate.pendingForceRefresh = false;
    gate.chain = 0;
    return { action: "idle" };
  }
  if (gate.chain >= maxChain) {
    // 要求は破棄しない。自動4回目は禁止。chain を戻し次の外部 start を許可する
    if (lastForceRefresh) gate.pendingForceRefresh = true;
    gate.chain = 0;
    return {
      action: "defer-pending",
      forceRefresh: gate.pendingForceRefresh,
    };
  }
  const forceRefresh = gate.pendingForceRefresh || lastForceRefresh;
  gate.pending = false;
  gate.pendingForceRefresh = false;
  return { action: "restart", forceRefresh };
}

/** start / restart 直前に呼ぶ */
export function beginResync(gate: ResyncRequestGate): void {
  gate.running = true;
  gate.chain += 1;
}
