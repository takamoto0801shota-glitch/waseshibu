import {
  isAfterTaskOtherSubjectId,
  readAfterTaskRows,
  type AfterTaskRow,
} from "@/lib/breakAfterTasks";
import { translateSubject } from "@/lib/i18n/catalog";
import { getI18nLocale, translate } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/types";
import { pickRandomVariant } from "./pickMessageVariant";

/**
 * 危機ステージ（予約・戻れない危機で共通）
 * +3 → stage1 / +6 → stage2 / +9 → stageMid / +15 → stage3
 * 延長繰り返し → stage4
 */
export type CrisisStage = 1 | 2 | "mid" | 3 | 4;

type CrisisVariant = {
  id: string;
  titleKey: string;
  bodyKey: string;
};

const CRISIS_STAGE_VARIANTS: Record<CrisisStage, readonly CrisisVariant[]> = {
  1: [
    {
      id: "s1v1",
      titleKey: "notification.crisisS1v1Title",
      bodyKey: "notification.crisisS1v1Body",
    },
    {
      id: "s1v2",
      titleKey: "notification.crisisS1v2Title",
      bodyKey: "notification.crisisS1v2Body",
    },
    {
      id: "s1v3",
      titleKey: "notification.crisisS1v3Title",
      bodyKey: "notification.crisisS1v3Body",
    },
  ],
  2: [
    {
      id: "s2v2",
      titleKey: "notification.crisisS2v2Title",
      bodyKey: "notification.crisisS2v2Body",
    },
    {
      id: "s2v3",
      titleKey: "notification.crisisS2v3Title",
      bodyKey: "notification.crisisS2v3Body",
    },
  ],
  mid: [
    {
      id: "smv1",
      titleKey: "notification.crisisSMidv1Title",
      bodyKey: "notification.crisisSMidv1Body",
    },
    {
      id: "smv2",
      titleKey: "notification.crisisSMidv2Title",
      bodyKey: "notification.crisisSMidv2Body",
    },
  ],
  3: [
    {
      id: "s3v2",
      titleKey: "notification.crisisS3v2Title",
      bodyKey: "notification.crisisS3v2Body",
    },
    {
      id: "s3v3",
      titleKey: "notification.crisisS3v3Title",
      bodyKey: "notification.crisisS3v3Body",
    },
  ],
  4: [
    {
      id: "s4v1",
      titleKey: "notification.crisisS4v1Title",
      bodyKey: "notification.crisisS4v1Body",
    },
    {
      id: "s4v2",
      titleKey: "notification.crisisS4v2Title",
      bodyKey: "notification.crisisS4v2Body",
    },
  ],
};

/** →科目　やること（科目とやることが揃っているとき） */
export function formatCrisisPlanLines(
  rows: AfterTaskRow[] = readAfterTaskRows(),
  locale: Locale = getI18nLocale()
): string {
  const row = rows[0];
  if (!row) return "";
  const text = row.text.trim();
  if (!row.subjectId || !text) return "";
  const subject = isAfterTaskOtherSubjectId(row.subjectId)
    ? translate("break.afterTasksOther", undefined, locale)
    : translateSubject(row.subjectId, locale);
  if (!subject) return "";
  return `→${subject}　${text}`;
}

/** 予定あり: ⚠️勉強→科目 やること⚠️ / なし: フォールバックタイトル */
export function formatCrisisTitle(
  fallbackTitleKey: string,
  plans: string,
  locale: Locale = getI18nLocale()
): string {
  if (plans) {
    return translate(
      "notification.crisisTitleWithPlan",
      { plan: plans },
      locale
    );
  }
  return translate(fallbackTitleKey, undefined, locale);
}

function flattenCrisisText(text: string): string {
  return text.replace(/[\r\n]+/g, "").trim();
}

/**
 * 危機本文の末尾に →科目　やること を付ける（改行なし・全ステージ共通）。
 * 科目／やることが無いときは本文のみ。
 */
export function appendCrisisPlanToBody(
  body: string,
  locale: Locale = getI18nLocale()
): string {
  const flat = flattenCrisisText(body);
  const plan = formatCrisisPlanLines(undefined, locale);
  if (!plan) return flat;
  return `${flat}${plan}`;
}

/** ステージ内をランダム（直前と同じ id は避ける）。本文末尾に計画行を共通付与 */
export function buildCrisisStageMessage(stage: CrisisStage): {
  title: string;
  body: string;
  variantId: string;
} {
  const locale = getI18nLocale();
  const variants = CRISIS_STAGE_VARIANTS[stage];
  const ids = variants.map((v) => v.id);
  const pickedId = pickRandomVariant(ids, `crisis-stage-${stage}`);
  const variant = variants.find((v) => v.id === pickedId) ?? variants[0]!;
  return {
    title: flattenCrisisText(
      translate(variant.titleKey, undefined, locale)
    ),
    body: appendCrisisPlanToBody(
      translate(variant.bodyKey, undefined, locale),
      locale
    ),
    variantId: variant.id,
  };
}

const STABLE_CRISIS_PREFIX = "af-crisis-msg:";
const stableCrisisMessages = new Map<
  string,
  { title: string; body: string; variantId: string }
>();

function stableCrisisStorageKey(eventLockKey: string, stage: CrisisStage): string {
  return `${eventLockKey}:stage-${stage}`;
}

/**
 * 同一イベント・同一ステージでは本命と backup が同じ文言になるようロックする。
 * 再 sync でも同じ variant を再利用する。
 */
export function getStableCrisisStageMessage(
  stage: CrisisStage,
  eventLockKey: string
): { title: string; body: string; variantId: string } {
  const key = stableCrisisStorageKey(eventLockKey, stage);
  const mem = stableCrisisMessages.get(key);
  if (mem) return mem;

  if (typeof window !== "undefined" && typeof sessionStorage !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${STABLE_CRISIS_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          title?: string;
          body?: string;
          variantId?: string;
        };
        if (parsed.title && parsed.body && parsed.variantId) {
          const locked = {
            title: parsed.title,
            body: parsed.body,
            variantId: parsed.variantId,
          };
          stableCrisisMessages.set(key, locked);
          return locked;
        }
      }
    } catch {
      /* ignore */
    }
  }

  const built = buildCrisisStageMessage(stage);
  stableCrisisMessages.set(key, built);
  if (typeof window !== "undefined" && typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.setItem(
        `${STABLE_CRISIS_PREFIX}${key}`,
        JSON.stringify(built)
      );
    } catch {
      /* ignore */
    }
  }
  return built;
}

/** 危機イベント終了・cancel 時にロックを捨てる */
export function clearStableCrisisMessages(eventLockKey: string): void {
  const prefix = `${eventLockKey}:`;
  for (const key of [...stableCrisisMessages.keys()]) {
    if (key.startsWith(prefix) || key === eventLockKey) {
      stableCrisisMessages.delete(key);
    }
  }
  if (typeof window !== "undefined" && typeof sessionStorage !== "undefined") {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const sk = sessionStorage.key(i);
        if (
          sk &&
          sk.startsWith(STABLE_CRISIS_PREFIX) &&
          sk.slice(STABLE_CRISIS_PREFIX.length).startsWith(prefix)
        ) {
          toRemove.push(sk);
        }
      }
      for (const sk of toRemove) sessionStorage.removeItem(sk);
    } catch {
      /* ignore */
    }
  }
}

/** 延長繰り返し（ステージ4）— eventLockKey で本命/backup を統一 */
export function pickCrisisExtendMessage(eventLockKey?: string): {
  title: string;
  body: string;
} {
  const built = eventLockKey
    ? getStableCrisisStageMessage(4, eventLockKey)
    : buildCrisisStageMessage(4);
  return { title: built.title, body: built.body };
}

export const CRISIS_EXTEND_DELAY_MS = 60_000;
/** お迎え：危機1回目（予約開始 T 基準） */
export const STUDY_PICKUP_CRISIS_FIRST_OFFSET_MS = 3 * 60_000;
/** 休憩終了から危機（戻らない）1回目までの待ち — 予約危機（T+3）と同じ */
export const CRISIS_NO_RETURN_DELAY_MS = STUDY_PICKUP_CRISIS_FIRST_OFFSET_MS;
/** 基準時刻（E / T）から延長推奨までのオフセット = T+14s（1回のみ） */
export const EXTEND_RECOMMEND_BEFORE_MS = 14_000;
/** お迎え：予約開始時刻 T から延長推奨までのオフセット = T+14s（1回のみ） */
export const STUDY_PICKUP_EXTEND_RECOMMEND_OFFSET_MS = EXTEND_RECOMMEND_BEFORE_MS;
/** 2回目以降の間隔 */
export const CRISIS_FOLLOWUP_INTERVAL_MS = 3 * 60_000;
/** 基準時刻（休憩終了 E / 予約開始 T）から危機を出す上限 */
export const CRISIS_LATE_OFFSET_MS = 15 * 60_000;

/**
 * 1回目オフセットのあと、上限まで interval おきのオフセット列（2回目以降）。
 * 例: first=3分 → [6, 9, 12, 15]、4回目（index 2）を除き [6, 9, 15]
 */
export function buildCrisisFollowupOffsetsMs(
  firstOffsetMs: number,
  intervalMs: number = CRISIS_FOLLOWUP_INTERVAL_MS,
  lastOffsetMs: number = CRISIS_LATE_OFFSET_MS
): number[] {
  const offsets: number[] = [];
  for (
    let t = firstOffsetMs + intervalMs;
    t <= lastOffsetMs;
    t += intervalMs
  ) {
    offsets.push(t);
  }
  return offsets.filter((_, index) => index !== 2);
}

export function getExtendRecommendMessage(): { title: string; body: string } {
  const locale = getI18nLocale();
  return {
    title: translate("notification.extendRecommendTitle", undefined, locale),
    body: translate("notification.extendRecommendBody", undefined, locale),
  };
}

/** 危機ステップ index → ステージ（0:+3, 1:+6, 2:+9, 3:+15） */
export function crisisStepIndexToStage(stepIndex: number): CrisisStage {
  if (stepIndex <= 0) return 1;
  if (stepIndex === 1) return 2;
  if (stepIndex === 2) return "mid";
  return 3;
}
