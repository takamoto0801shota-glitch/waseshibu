"use client";

/**
 * 最小 Push プローブ（クライアント）
 * 段階ごとにログを残し、UI 用のチェックリスト状態を返す。
 */

import {
  ensurePushSubscription,
  fetchVapidPublicKey,
  isWebPushSupported,
  serviceWorkerReadyWithTimeout,
} from "@/lib/push/client";
import { getServiceWorkerUrl } from "@/lib/swUrl";

const LOG = "[push-minimal]";

export type MinimalStageKey =
  | "subscriptionRegistered"
  | "subscriptionInDb"
  | "pushSendSuccess"
  | "swReceived"
  | "notificationShown";

export type MinimalStageState = {
  status: "pending" | "ok" | "fail" | "waiting";
  detail?: string;
};

export type MinimalProbeUiState = Record<MinimalStageKey, MinimalStageState>;

export function emptyMinimalStages(): MinimalProbeUiState {
  return {
    subscriptionRegistered: { status: "pending" },
    subscriptionInDb: { status: "pending" },
    pushSendSuccess: { status: "pending" },
    swReceived: { status: "pending" },
    notificationShown: { status: "pending" },
  };
}

function log(stage: string, data?: unknown) {
  if (data !== undefined) console.info(LOG, stage, data);
  else console.info(LOG, stage);
}

export async function registerMinimalSubscription(): Promise<{
  ok: boolean;
  stages: Pick<
    MinimalProbeUiState,
    "subscriptionRegistered" | "subscriptionInDb"
  >;
  error?: string;
}> {
  const stages: Pick<
    MinimalProbeUiState,
    "subscriptionRegistered" | "subscriptionInDb"
  > = {
    subscriptionRegistered: { status: "pending" },
    subscriptionInDb: { status: "pending" },
  };

  if (!isWebPushSupported()) {
    log("unsupported");
    stages.subscriptionRegistered = {
      status: "fail",
      detail: "unsupported",
    };
    return { ok: false, stages, error: "unsupported" };
  }

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  log("permission", permission);
  if (permission !== "granted") {
    stages.subscriptionRegistered = {
      status: "fail",
      detail: `permission=${permission}`,
    };
    return { ok: false, stages, error: "denied" };
  }

  try {
    await navigator.serviceWorker.register(getServiceWorkerUrl(), {
      scope: "/",
    });
    const reg = await serviceWorkerReadyWithTimeout();
    log("sw registration", { ok: Boolean(reg?.active || reg?.waiting) });
    if (!reg) {
      stages.subscriptionRegistered = {
        status: "fail",
        detail: "sw_register_failed",
      };
      return { ok: false, stages, error: "sw_register_failed" };
    }
  } catch (e) {
    log("sw register error", e);
    stages.subscriptionRegistered = {
      status: "fail",
      detail: "sw_register_failed",
    };
    return { ok: false, stages, error: "sw_register_failed" };
  }

  const vapid = await fetchVapidPublicKey();
  log("vapid public key", { ok: Boolean(vapid) });
  if (!vapid) {
    stages.subscriptionRegistered = {
      status: "fail",
      detail: "vapid_missing",
    };
    return { ok: false, stages, error: "vapid_missing" };
  }

  try {
    const sub = await ensurePushSubscription();
    log("ensurePushSubscription", {
      ok: Boolean(sub),
      endpointTail: sub?.endpoint?.slice(-24),
    });
    if (!sub) {
      stages.subscriptionRegistered = {
        status: "fail",
        detail: "subscribe_failed",
      };
      return { ok: false, stages, error: "subscribe_failed" };
    }
    stages.subscriptionRegistered = {
      status: "ok",
      detail: sub.endpoint.slice(-32),
    };
    // persist は ensure 内。DB 存在は次の API で確認する。
    stages.subscriptionInDb = { status: "waiting", detail: "check via API" };
    return { ok: true, stages };
  } catch (e) {
    log("subscribe error", e);
    stages.subscriptionRegistered = {
      status: "fail",
      detail: e instanceof Error ? e.message : "subscribe_failed",
    };
    return { ok: false, stages, error: "subscribe_failed" };
  }
}

export async function startMinimalDelayedPush(): Promise<{
  ok: boolean;
  probeId?: string;
  fireAt?: number;
  subscriptionInDb?: boolean;
  error?: string;
  stageFailed?: string;
}> {
  log("POST /api/push/minimal-test");
  const res = await fetch("/api/push/minimal-test", {
    method: "POST",
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    probeId?: string;
    fireAt?: number;
    error?: string;
    stageFailed?: string;
    stages?: { subscriptionInDb?: boolean };
    subscriptionCount?: number;
  };
  log("POST response", { status: res.status, data });
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error ?? `HTTP ${res.status}`,
      stageFailed: data.stageFailed,
      subscriptionInDb: data.stages?.subscriptionInDb,
    };
  }
  return {
    ok: true,
    probeId: data.probeId,
    fireAt: data.fireAt,
    subscriptionInDb: true,
  };
}

export async function pollMinimalSendResult(
  probeId: string,
  timeoutMs = 25_000
): Promise<{ ok: boolean; detail?: string }> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const res = await fetch(
      `/api/push/minimal-test?probeId=${encodeURIComponent(probeId)}`,
      { credentials: "same-origin" }
    );
    const data = (await res.json().catch(() => ({}))) as {
      send?: { ok?: boolean; sent?: number; error?: string } | null;
    };
    log("poll send", { status: res.status, send: data.send });
    if (data.send) {
      return {
        ok: Boolean(data.send.ok),
        detail: data.send.ok
          ? `sent=${data.send.sent}`
          : data.send.error ?? "send failed",
      };
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return { ok: false, detail: "timeout waiting for server send" };
}

export function listenMinimalSwEvents(
  onEvent: (stage: "swReceived" | "notificationShown", ok: boolean, detail?: string) => void
): () => void {
  const handler = (event: MessageEvent) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type !== "ASTROFOCUS_PUSH_MINIMAL") return;
    log("sw message", data);
    if (data.stage === "sw_received") {
      onEvent("swReceived", true, data.tag);
    }
    if (data.stage === "notification_shown") {
      onEvent("notificationShown", Boolean(data.ok), data.error);
    }
  };
  navigator.serviceWorker?.addEventListener("message", handler);
  return () => {
    navigator.serviceWorker?.removeEventListener("message", handler);
  };
}
