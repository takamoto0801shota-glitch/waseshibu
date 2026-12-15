import type {
  NotificationProvider,
  NotificationPermissionState,
} from "./types";
import { serviceWorkerReadyWithTimeout } from "@/lib/push/client";
import { getServiceWorkerUrl } from "@/lib/swUrl";

const PERMISSION_ASKED_KEY = "astrofocus_notification_permission_asked_v1";
const LEGACY_LOCAL_SCHEDULES_PURGED_KEY =
  "astrofocus_legacy_local_schedules_purged_v1";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function readPermission(): NotificationPermissionState {
  if (!isBrowser() || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isBrowser() || !("serviceWorker" in navigator)) return null;
  return serviceWorkerReadyWithTimeout();
}

async function postPurgeLegacyToServiceWorker(): Promise<void> {
  const message = { type: "PURGE_LEGACY_SCHEDULES" as const };
  const registration = await getServiceWorkerRegistration();
  if (registration?.active) {
    registration.active.postMessage(message);
    return;
  }
  const controller = navigator.serviceWorker.controller;
  if (controller) controller.postMessage(message);
}

/**
 * Phase 0: 旧ローカル予約（IndexedDB）を1回だけ破棄。
 * サーバー Web Push 予約には触れない。
 */
export async function purgeLegacyLocalSchedulesOnce(): Promise<void> {
  if (!isBrowser()) return;

  try {
    if (localStorage.getItem(LEGACY_LOCAL_SCHEDULES_PURGED_KEY) === "1") return;
  } catch {
    return;
  }

  await getServiceWorkerRegistration();
  await postPurgeLegacyToServiceWorker();

  try {
    localStorage.setItem(LEGACY_LOCAL_SCHEDULES_PURGED_KEY, "1");
  } catch {
    /* ignore */
  }
}

export const webNotificationProvider: NotificationProvider = {
  async register() {
    if (!isBrowser() || !("serviceWorker" in navigator)) return;
    try {
      await navigator.serviceWorker.register(getServiceWorkerUrl(), {
        scope: "/",
      });
      await serviceWorkerReadyWithTimeout();
    } catch {
      /* 非HTTPS・未対応環境 */
    }
  },

  getPermission() {
    return readPermission();
  },

  async requestPermissionIfNeeded() {
    const current = readPermission();
    if (current !== "default") return current;

    if (!isBrowser() || !("Notification" in window)) return "unsupported";

    try {
      const asked = localStorage.getItem(PERMISSION_ASKED_KEY) === "1";
      if (asked) return "default";
      localStorage.setItem(PERMISSION_ASKED_KEY, "1");
      return await Notification.requestPermission();
    } catch {
      return "default";
    }
  },
};
