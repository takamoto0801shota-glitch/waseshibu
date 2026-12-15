import webpush from "web-push";
import { getVapidConfig, isVapidConfigured } from "./vapid";

export type PushSubscriptionKeys = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /**
   * 予定表スロット識別子（scheduled_pushes.kind）。
   * SW の安定表示 tag に使う。soft と soft_backup を別通知にするために必須。
   */
  kind?: string;
  /** false のとき同一 tag の再表示でバナーを立て直さない（同文 soft 用） */
  renotify?: boolean;
};

export type SendResult =
  | { ok: true }
  | { ok: false; gone: boolean; statusCode?: number; message: string };

let configured = false;

function ensureWebPush(): boolean {
  if (!isVapidConfigured()) return false;
  if (!configured) {
    const { publicKey, privateKey, subject } = getVapidConfig();
    webpush.setVapidDetails(subject, publicKey, privateKey);
    configured = true;
  }
  return true;
}

export async function sendWebPush(
  subscription: PushSubscriptionKeys,
  payload: PushPayload,
  options?: {
    /** 既定 high。購読 probe は very-low */
    urgency?: "very-low" | "low" | "normal" | "high";
    ttlSeconds?: number;
  }
): Promise<SendResult> {
  if (!ensureWebPush()) {
    return { ok: false, gone: false, message: "VAPID not configured" };
  }

  try {
    await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url ?? "/",
        tag: payload.tag ?? "astrofocus",
        ...(typeof payload.kind === "string" && payload.kind
          ? { kind: payload.kind }
          : {}),
        ...(payload.renotify === false ? { renotify: false } : {}),
        ...(payload.renotify === true ? { renotify: true } : {}),
      }),
      {
        TTL: options?.ttlSeconds ?? 60 * 60,
        urgency: options?.urgency ?? "high",
      }
    );
    return { ok: true };
  } catch (error) {
    const statusCode =
      typeof error === "object" &&
      error &&
      "statusCode" in error &&
      typeof (error as { statusCode?: unknown }).statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : undefined;
    const gone = statusCode === 404 || statusCode === 410;
    const message =
      error instanceof Error ? error.message : "Push send failed";
    return { ok: false, gone, statusCode, message };
  }
}
