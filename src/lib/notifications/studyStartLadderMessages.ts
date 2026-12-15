import { getI18nLocale, translate } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/types";
import { formatCrisisPlanLines } from "./crisisMessages";

/**
 * 予約・普通の休憩で共通の「勉強開始前ラダー」
 * 5分(5:00+backup) → 3分(3:30+soft+7s) → 1分半(1:30+soft同文+7s) → 1:00 → 開始(+soft)
 */

function planLine(locale: Locale): string {
  return formatCrisisPlanLines(undefined, locale);
}

function appendPlan(bodyCore: string, locale: Locale, newline = false): string {
  const plan = planLine(locale);
  if (!plan) return bodyCore;
  return newline ? `${bodyCore}\n${plan}` : `${bodyCore}${plan}`;
}

/** 5分前 — 椅子に座る（予定行なし）。短休憩時はタイトルが「3分後」表記 */
export function getLadderFiveMinuteMessage(options?: {
  shortFreeTime?: boolean;
}): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  const titleKey = options?.shortFreeTime
    ? "notification.ladder5minShortTitle"
    : "notification.ladder5minTitle";
  return {
    title: translate(titleKey, undefined, locale),
    body: translate("notification.ladder5minBody", undefined, locale),
  };
}

/** 5分枠 backup — 別タイトル・別本文（予定行なし） */
export function getLadderFiveMinuteBackupMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  return {
    title: translate("notification.ladder5minBackupTitle", undefined, locale),
    body: translate("notification.ladder5minBackupBody", undefined, locale),
  };
}

/** 3分前 — 勉強道具を取りに行く */
export function getLadderThreeMinuteMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  const title = translate("notification.ladder3minTitle", undefined, locale);
  const bodyCore = translate("notification.ladder3minBody", undefined, locale);
  return { title, body: appendPlan(bodyCore, locale) };
}

/** 3分枠 soft（本命+7s） */
export function getLadderThreeMinuteSoftMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  return {
    title: translate("notification.ladder3minSoftTitle", undefined, locale),
    body: translate("notification.ladder3minSoftBody", undefined, locale),
  };
}

/** 1分半 — 準備（soft も同文） */
export function getLadderOneMinuteMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  const title = translate("notification.ladder1minTitle", undefined, locale);
  const bodyCore = translate("notification.ladder1minBody", undefined, locale);
  return { title, body: appendPlan(bodyCore, locale) };
}

/** 1分半 soft — 本命と同文（本命+7s） */
export function getLadderOneMinuteSoftMessage(): {
  title: string;
  body: string;
} {
  return getLadderOneMinuteMessage();
}

/** 45秒枠（表示名30秒） */
export function getLadderThirtySecondsMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  return {
    title: translate("notification.ladder30sTitle", undefined, locale),
    body: translate("notification.ladder30sBody", undefined, locale),
  };
}

/** 開始ちょうど — backup なし・予定行なし */
export function getLadderStartMessage(): { title: string; body: string } {
  const locale = getI18nLocale();
  return {
    title: translate("notification.ladderStartTitle", undefined, locale),
    body: translate("notification.ladderStartBody", undefined, locale),
  };
}

/** 開始ちょうど soft — 本命相対 +7s（予定行なし。soft_backup なし） */
export function getLadderStartSoftMessage(): { title: string; body: string } {
  const locale = getI18nLocale();
  return {
    title: translate("notification.ladderStartSoftTitle", undefined, locale),
    body: translate("notification.ladderStartSoftBody", undefined, locale),
  };
}
