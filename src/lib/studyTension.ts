import { getI18nLocale, translate, translateTension } from "./i18n";
import { optimizeRhythmForBudget } from "./rhythmCoach";
import { DailyPlan, StudyMode } from "./types";

export { isTensionBonusBlockId, TENSION_BONUS_STEP_ID } from "./tensionBonus";

export type StudyTension =
  | "very_averse"
  | "averse"
  | "normal"
  | "motivated";

export const STUDY_TENSION_OPTIONS: {
  value: StudyTension;
  label: string;
}[] = [
  {
    value: "very_averse",
    label: "軽め",
  },
  {
    value: "averse",
    label: "普通",
  },
  {
    value: "normal",
    label: "本気",
  },
  {
    value: "motivated",
    label: "学年一モード",
  },
];

const TENSION_BONUS_MINUTES: Record<StudyTension, number> = {
  very_averse: 20,
  averse: 10,
  normal: 0,
  motivated: 0,
};

export function usesOpenEndedStudyRamp(
  tension: StudyTension | null | undefined
): boolean {
  return (
    tension === "very_averse" ||
    tension === "averse" ||
    tension === "normal"
  );
}

export function getModeForTension(
  tension: StudyTension | null | undefined
): StudyMode {
  if (tension === "very_averse") return "light";
  if (tension === "averse") return "self_study";
  if (tension === "normal") return "serious";
  if (tension === "motivated") return "top_grade";
  return "self_study";
}

/** テンションに応じた勉強↔休憩のリズム（普通・嫌系＝自習、やる気＝本気） */
export function getRhythmModeForTension(
  tension: StudyTension | null | undefined
): StudyMode {
  if (tension === "motivated") return "serious";
  return "self_study";
}

/** ロードマップ・セッションの交互スケジュール計算に使うモード */
export function getPlanScheduleMode(plan: {
  rhythmScheduleMode?: StudyMode;
  mode: StudyMode;
}): StudyMode {
  return plan.rhythmScheduleMode ?? plan.mode;
}

export function getTensionBonusMinutes(
  tension: StudyTension | null | undefined
): number {
  if (!tension) return 0;
  return TENSION_BONUS_MINUTES[tension];
}

export function getTensionBonusDescription(
  tension: StudyTension | null | undefined
): string | null {
  const bonus = getTensionBonusMinutes(tension);
  if (bonus <= 0) return null;
  return translate("tension.bonus", { n: bonus }, getI18nLocale());
}

/** @deprecated Version3: 嫌系でもロードマップを表示（特別フリータイムは先に休むルートのみ） */
export function shouldSkipRoadmapDisplay(
  _tension: StudyTension | null | undefined
): boolean {
  return false;
}

/** 今日の勉強テンションをプランへ反映（セッション未開始時はロードマップも再生成） */
export function applyStudyTensionToPlan(
  plan: DailyPlan,
  tension: StudyTension | null | undefined,
  options?: { resetRoadmap?: boolean }
): DailyPlan {
  const sessionStarted =
    plan.log.length > 0 || (plan.tensionBonusDoneMinutes ?? 0) > 0;

  const next: DailyPlan = {
    ...plan,
    studyTension: tension ?? plan.studyTension ?? null,
    tensionBonusMinutes: plan.tensionBonusMinutes ?? 0,
    tensionBonusDoneMinutes: plan.tensionBonusDoneMinutes ?? 0,
  };

  if (!sessionStarted) {
    const rhythmMode = getRhythmModeForTension(tension);
    const studyBudget = next.targetStudyMinutes ?? 120;
    const rewardBudget =
      next.targetRewardMinutes ?? Math.max(0, Math.round(studyBudget / 4));
    next.rhythm = optimizeRhythmForBudget(
      rhythmMode,
      studyBudget,
      rewardBudget
    );
    next.rhythmScheduleMode = rhythmMode;
  }

  if (options?.resetRoadmap && !sessionStarted) {
    next.roadmapSteps = undefined;
  }

  return next;
}

export function formatStudyTensionLabel(
  tension: StudyTension | null | undefined
): string {
  return translateTension(tension, getI18nLocale());
}

