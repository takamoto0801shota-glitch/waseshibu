/**
 * サーバー Push API を呼んでよいか。
 * ゲスト・未ログインでは /api/push/* が 401 になるので、呼ぶ前に止める。
 */

import { isGuestModeActive } from "@/lib/guestMode";

let allowed = false;
const listeners = new Set<() => void>();

/** 描画中に門だけ合わせる。購読者への通知はしない。 */
export function syncServerPushAllowed(next: boolean): void {
  allowed = next;
}

export function setServerPushAllowed(next: boolean): void {
  if (allowed === next) return;
  allowed = next;
  for (const listener of listeners) listener();
}

export function isServerPushAllowed(): boolean {
  // ゲスト cookie / session は描画より先に読める。ログイン判定より先に止める。
  if (isGuestModeActive()) return false;
  return allowed;
}

export function subscribeServerPushAllowed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
