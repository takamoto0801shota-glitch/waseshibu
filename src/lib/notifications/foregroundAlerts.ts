import { emitV4Event } from "@/lib/feedback/emitV4Event";
import { playTimerEndChime } from "@/lib/feedback/timerEndChime";
import {
  getFreeTimeFiveMinuteMessage,
  getFreeTimeThreeMinuteMessage,
  getFreeTimeOneMinuteMessage,
  getFreeTimeThirtySecondsMessage,
  pickFreeTimeEndMessage,
} from "@/lib/notifications/freeTimeMessages";

/** ラダー段の OS 通知（サーバー Push 欠報時の FG 補助） */
export async function showLadderOsNotification(opts: {
  title: string;
  body: string;
  tag: string;
  url?: string;
}): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;

  const icon = new URL("/icon", window.location.origin).href;
  const options: NotificationOptions & { renotify?: boolean } = {
    body: opts.body,
    tag: opts.tag,
    // Push 本命+backup と重ねない。同じ tag の再通知で 3通目を作らない
    renotify: false,
    data: { url: opts.url ?? "/session?resume=1", group: "ladder-fg" },
    icon,
    badge: icon,
  };

  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) {
      await reg.showNotification(opts.title, options);
      return;
    }
  } catch {
    /* fall through */
  }

  try {
    new Notification(opts.title, options);
  } catch {
    /* ignore */
  }
}

function ladderUrl(): string {
  if (typeof window === "undefined") return "/session?resume=1";
  const path = window.location.pathname;
  if (path.startsWith("/break")) return "/break?resume=1";
  if (path.startsWith("/pickup-complete")) return "/pickup-complete";
  return "/session?resume=1";
}

/** 自由時間：5分前（フォアグラウンド OS）。短休憩時はタイトルが「3分後」表記 */
export function deliverFreeTimeFiveMinuteAlert(options?: {
  shortFreeTime?: boolean;
}): void {
  const msg = getFreeTimeFiveMinuteMessage({
    shortFreeTime: options?.shortFreeTime === true,
  });
  void showLadderOsNotification({
    ...msg,
    // サーバー Push と同じ tag（二重表示でスロットを食わない）
    tag: "astrofocus-ladder-5min",
    url: ladderUrl(),
  });
}

/** 自由時間：3分前 */
export function deliverFreeTimeThreeMinuteAlert(): void {
  const msg = getFreeTimeThreeMinuteMessage();
  void showLadderOsNotification({
    ...msg,
    tag: "astrofocus-ladder-3min",
    url: ladderUrl(),
  });
}

/** 自由時間：残り1分（フォアグラウンド） */
export function deliverFreeTimeOneMinuteAlert(): void {
  emitV4Event("free_time_last_minute");
  const msg = getFreeTimeOneMinuteMessage();
  void showLadderOsNotification({
    ...msg,
    tag: "astrofocus-ladder-1min",
    url: ladderUrl(),
  });
}

/** 自由時間：残り30秒（フォアグラウンド） */
export function deliverFreeTimeThirtySecondsAlert(): void {
  emitV4Event("free_time_thirty_seconds");
  const msg = getFreeTimeThirtySecondsMessage();
  void showLadderOsNotification({
    ...msg,
    tag: "astrofocus-ladder-30s",
    url: ladderUrl(),
  });
}

/** 自由時間：終了（フォアグラウンド） */
export function deliverFreeTimeEndAlert(): void {
  emitV4Event("free_time_complete");
  const msg = pickFreeTimeEndMessage();
  void showLadderOsNotification({
    ...msg,
    tag: "astrofocus-ladder-end",
    url: ladderUrl(),
  });
}

/** お迎え開始ちょうど（Push と同じ tag で畳む） */
export function deliverStudyPickupStartAlert(): void {
  const msg = pickFreeTimeEndMessage();
  void showLadderOsNotification({
    ...msg,
    tag: "astrofocus-pickup-start",
    url: "/pickup-complete",
  });
}

/** 勉強タイマー：終了（フォアグラウンド — OS通知は出さない） */
export function deliverStudyEndAlert(): void {
  emitV4Event("study_timer_end");
  playTimerEndChime();
}

/**
 * 危機：ラダーと同じ経路で OS 通知（SW showNotification）。
 * サーバー Push 欠報時のフォアグラウンド補助。
 */
export async function showCrisisOsNotification(opts: {
  title: string;
  body: string;
  tag: string;
  url: string;
}): Promise<void> {
  await showLadderOsNotification(opts);
}
