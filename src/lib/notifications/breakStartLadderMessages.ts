import { getI18nLocale, translate } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/types";
import { formatCrisisPlanLines } from "./crisisMessages";

/**
 * ホーム「勉強中にひと休憩」の開始前ラダー（予約 notification.ladder* とは別キー）
 */

function appendPlan(bodyCore: string, locale: Locale, newline = false): string {
  const plan = formatCrisisPlanLines(undefined, locale);
  if (!plan) return bodyCore;
  return newline ? `${bodyCore}\n${plan}` : `${bodyCore}${plan}`;
}

export function getBreakLadderFiveMinuteMessage(options?: {
  shortFreeTime?: boolean;
}): { title: string; body: string } {
  const locale = getI18nLocale();
  const titleKey = options?.shortFreeTime
    ? "notification.breakLadder5minShortTitle"
    : "notification.breakLadder5minTitle";
  return {
    title: translate(titleKey, undefined, locale),
    body: translate("notification.breakLadder5minBody", undefined, locale),
  };
}

export function getBreakLadderFiveMinuteBackupMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  return {
    title: translate("notification.breakLadder5minBackupTitle", undefined, locale),
    body: translate("notification.breakLadder5minBackupBody", undefined, locale),
  };
}

export function getBreakLadderThreeMinuteMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  const title = translate("notification.breakLadder3minTitle", undefined, locale);
  const bodyCore = translate("notification.breakLadder3minBody", undefined, locale);
  return { title, body: appendPlan(bodyCore, locale) };
}

export function getBreakLadderThreeMinuteSoftMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  return {
    title: translate("notification.breakLadder3minSoftTitle", undefined, locale),
    body: translate("notification.breakLadder3minSoftBody", undefined, locale),
  };
}

export function getBreakLadderThirtySecondsMessage(): {
  title: string;
  body: string;
} {
  const locale = getI18nLocale();
  return {
    title: translate("notification.breakLadder30sTitle", undefined, locale),
    body: translate("notification.breakLadder30sBody", undefined, locale),
  };
}

export function getBreakLadderStartMessage(): { title: string; body: string } {
  const locale = getI18nLocale();
  return {
    title: translate("notification.breakLadderStartTitle", undefined, locale),
    body: translate("notification.breakLadderStartBody", undefined, locale),
  };
}

export function getBreakLadderStartSoftMessage(): { title: string; body: string } {
  const locale = getI18nLocale();
  return {
    title: translate("notification.breakLadderStartSoftTitle", undefined, locale),
    body: translate("notification.breakLadderStartSoftBody", undefined, locale),
  };
}