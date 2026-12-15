import type { StudyCompletionReward } from "@/lib/cosmos/studyCompletionReward";
import { getI18nLocale, translate } from "@/lib/i18n";

/**
 * 勉強終了 Push 文言（全経路で統一）。
 * タイトル: 目標勉強時間になりました！
 * 本文: 一度ASTROFOCUSに戻って、このあとどうするか決めてください
 *
 * --- 保存: 旧・宇宙リワード連動キー（push.studyEndEvolved* / Changed*）は残置 ---
 */

/** 勉強終了の統一文言 */
export function studyEndCommonPushCopy(_minutes?: number): {
  title: string;
  body: string;
} {
  const loc = getI18nLocale();
  return {
    title: translate("push.studyEndTitle", undefined, loc),
    body: translate("push.studyEndBody", undefined, loc),
  };
}

/** @deprecated 互換。統一文言を返す */
export function studyEndCosmosRewardPushCopy(_reward: StudyCompletionReward): {
  title: string;
  body: string;
} {
  return studyEndCommonPushCopy();
}

/**
 * 勉強終了 Push 文言。宇宙 UI／リワードに依存せず統一。
 */
export function studyEndPushCopy(_opts?: {
  minutes?: number;
  reward?: StudyCompletionReward | null;
}): {
  title: string;
  body: string;
} {
  return studyEndCommonPushCopy(_opts?.minutes);
}

/** @deprecated 互換 */
export function studyEndRewardPushCopy(reward: StudyCompletionReward): {
  title: string;
  body: string;
} {
  return studyEndCosmosRewardPushCopy(reward);
}
