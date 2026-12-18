import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type {
  LocalNotificationRequest,
  NotificationPermissionState,
  NotificationProvider,
} from "./types";

const PERMISSION_ASKED_KEY = "astrofocus_cap_local_permission_asked_v1";
/** StudyingView などが provider 差し替え後に再 sync するためのイベント */
export const CAP_LOCAL_NOTIFY_READY_EVENT = "astrofocus:cap-local-notify-ready";
const STUDY_SPLIT_CHANNEL_ID = "astrofocus_study_split";
/** ファイル無しでも OS 既定音へフォールバックさせるためのプレースホルダ */
const DEFAULT_LOCAL_SOUND = "default";

let cachedPermission: NotificationPermissionState = "default";

function isNative(): boolean {
  return typeof window !== "undefined" && Capacitor.isNativePlatform();
}

function mapPermission(
  state: string | undefined
): NotificationPermissionState {
  if (state === "granted") return "granted";
  if (state === "denied") return "denied";
  if (state === "prompt" || state === "prompt-with-rationale") return "default";
  return "default";
}

async function readPermission(): Promise<NotificationPermissionState> {
  if (!isNative()) return "unsupported";
  try {
    const result = await LocalNotifications.checkPermissions();
    cachedPermission = mapPermission(result.display);
    return cachedPermission;
  } catch {
    cachedPermission = "unsupported";
    return "unsupported";
  }
}

/**
 * Capacitor Local Notifications。
 * Web Push の schedule / cancel / fence 経路には接続しない。
 * setNotificationProvider(capacitorNotificationProvider) で差し替える。
 */
export const capacitorNotificationProvider: NotificationProvider = {
  async register() {
    if (!isNative()) return;
    try {
      // iOS 15+: 事前にチャネル相当の登録は不要。失敗しても落とさない。
      await LocalNotifications.checkPermissions();
      // Android: 音付きチャネル（無指定だと無音になりやすい）
      try {
        await LocalNotifications.createChannel({
          id: STUDY_SPLIT_CHANNEL_ID,
          name: "Study schedule",
          description: "Timetable segment end",
          importance: 5,
          visibility: 1,
          vibration: true,
          sound: DEFAULT_LOCAL_SOUND,
        });
      } catch {
        /* チャネル作成失敗でも schedule 自体は試す */
      }
    } catch {
      /* ignore */
    }
  },

  getPermission() {
    if (!isNative()) return "unsupported";
    return cachedPermission;
  },

  async requestPermissionIfNeeded() {
    if (!isNative()) return "unsupported";
    try {
      const current = await readPermission();
      if (current === "granted" || current === "denied") return current;

      try {
        if (localStorage.getItem(PERMISSION_ASKED_KEY) === "1") {
          return current;
        }
        localStorage.setItem(PERMISSION_ASKED_KEY, "1");
      } catch {
        /* storage 不可でも続行 */
      }

      const requested = await LocalNotifications.requestPermissions();
      cachedPermission = mapPermission(requested.display);
      return cachedPermission;
    } catch {
      // 権限拒否・OS エラーでもアプリを落とさない
      cachedPermission = "denied";
      return "denied";
    }
  },

  async scheduleLocal(req: LocalNotificationRequest) {
    if (!isNative()) return false;
    const id = Math.trunc(req.id);
    if (!Number.isFinite(id)) return false;
    const at = new Date(req.atMs);
    if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now() + 500) {
      return false;
    }

    try {
      const permission = await readPermission();
      if (permission !== "granted") return false;

      // 同一 ID を先に消してから再登録（二重通知防止）
      await LocalNotifications.cancel({ notifications: [{ id }] });
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title: req.title,
            body: req.body,
            schedule: { at, allowWhileIdle: true },
            // 未指定は無音。無いファイル名でも既定音にフォールバックする実装が多い
            sound: req.sound ?? DEFAULT_LOCAL_SOUND,
            channelId: req.channelId ?? STUDY_SPLIT_CHANNEL_ID,
            extra: req.extra ?? {},
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  },

  async cancelLocal(ids: number[]) {
    if (!isNative()) return;
    const notifications = ids
      .map((id) => Math.trunc(id))
      .filter((id) => Number.isFinite(id))
      .map((id) => ({ id }));
    if (notifications.length === 0) return;
    try {
      await LocalNotifications.cancel({ notifications });
    } catch {
      /* ignore */
    }
  },
};

/** 権限の正確な取得（ネイティブ専用） */
export async function getCapacitorLocalPermission(): Promise<NotificationPermissionState> {
  return readPermission();
}
