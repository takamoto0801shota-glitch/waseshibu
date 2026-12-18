export const FREE_TIME_NOTIFICATION_GROUP = "v4-free-time";

export const FREE_TIME_THIRTY_SECONDS_TAG = "astrofocus-free-time-30s";
export const FREE_TIME_END_TAG = "astrofocus-free-time-end";

export const STUDY_NOTIFICATION_GROUP = "v4-study";

export type NotificationPermissionState =
  | NotificationPermission
  | "unsupported"
  | "default";

/** Capacitor Local Notifications 用（Web Push 経路とは独立） */
export type LocalNotificationRequest = {
  /** 同一 ID で上書き／キャンセルする数値 ID */
  id: number;
  title: string;
  body: string;
  /** 発火時刻（Unix ms） */
  atMs: number;
  /**
   * 通知音。未指定だと無音になる端末がある。
   * ファイルが無い名前でも OS 既定音にフォールバックする実装が多い。
   */
  sound?: string;
  /** Android 通知チャネル ID */
  channelId?: string;
  extra?: Record<string, unknown>;
};

export interface NotificationProvider {
  register(): Promise<void>;
  getPermission(): NotificationPermissionState;
  requestPermissionIfNeeded(): Promise<NotificationPermissionState>;
  /**
   * ネイティブローカル通知の予約。
   * Web Push の schedule/cancel/fence とは別系統。未対応 provider は undefined。
   */
  scheduleLocal?(req: LocalNotificationRequest): Promise<boolean>;
  /** 同一 ID のローカル通知をキャンセル */
  cancelLocal?(ids: number[]): Promise<void>;
}
