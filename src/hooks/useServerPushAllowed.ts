"use client";

import { useSyncExternalStore } from "react";
import {
  isServerPushAllowed,
  subscribeServerPushAllowed,
} from "@/lib/push/serverPushAccess";

/** ログイン済みでサーバー Push を同期してよいとき true */
export function useServerPushAllowed(): boolean {
  return useSyncExternalStore(
    subscribeServerPushAllowed,
    isServerPushAllowed,
    () => false
  );
}
