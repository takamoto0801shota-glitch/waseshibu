"use client";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function fetchVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch("/api/push/vapid-public-key", {
      method: "GET",
      credentials: "same-origin",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { publicKey?: string | null };
    return data.publicKey ?? null;
  } catch {
    return null;
  }
}

export async function ensurePushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  if (Notification.permission !== "granted") return null;

  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    await persistSubscription(existing);
    return existing;
  }

  const publicKey = await fetchVapidPublicKey();
  if (!publicKey) return null;

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
  });
  await persistSubscription(subscription);
  return subscription;
}

async function persistSubscription(
  subscription: PushSubscription
): Promise<void> {
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;

  await fetch("/api/push/subscribe", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    }),
  });
}

export async function enableWebPushFromUserGesture(): Promise<{
  ok: boolean;
  permission: NotificationPermission | "unsupported";
  error?: string;
}> {
  if (!isWebPushSupported()) {
    return { ok: false, permission: "unsupported", error: "unsupported" };
  }

  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
  } catch {
    return {
      ok: false,
      permission: Notification.permission,
      error: "sw_register_failed",
    };
  }

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    return { ok: false, permission, error: "denied" };
  }

  try {
    const sub = await ensurePushSubscription();
    if (!sub) {
      return { ok: false, permission, error: "subscribe_failed" };
    }
    return { ok: true, permission };
  } catch {
    return { ok: false, permission, error: "subscribe_failed" };
  }
}

export async function scheduleServerPush(input: {
  kind: string;
  groupKey: string;
  dedupeKey: string;
  fireAt: number;
  title: string;
  body: string;
  url: string;
}): Promise<boolean> {
  try {
    const res = await fetch("/api/push/schedule", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cancelServerPushGroup(groupKey: string): Promise<void> {
  try {
    await fetch("/api/push/cancel", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey }),
    });
  } catch {
    /* ignore */
  }
}

export async function sendTestPush(): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const res = await fetch("/api/push/test", {
      method: "POST",
      credentials: "same-origin",
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: data.error ?? `HTTP ${res.status}` };
    }
    return { ok: Boolean(data.ok), error: data.error };
  } catch {
    return { ok: false, error: "network" };
  }
}
