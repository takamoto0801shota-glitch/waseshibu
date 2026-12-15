import { filterUnits } from "./exclusions";
import { getI18nLocale, translate } from "./i18n";
import {
  getRewardCapForMode,
  getScheduleHeadTiming,
  planRewardBlockMinutes,
  planStudyBlockMinutes,
  planStudyBlocksForRewards,
  ROADMAP_STUDY_MIN,
} from "./roadmapPlanner";
import {
  DailyPlan,
  MODE_BASELINE,
  MODE_CYCLE,
  MODE_STUDY_REWARD_RATIO,
  RhythmState,
  StudyMode,
  ScheduleBlock,
  SessionLogEntry,
  SubjectConfig,
  UserDesire,
  UserProfile,
} from "./types";

const TASK_SUFFIX: Record<string, string[]> = {
  数学: ["演習", "基礎", "応用"],
  英語: ["文法・単語", "リスニング", "読解"],
  国語: ["読解", "漢字", "作文"],
  古文: ["読み返し", "文法", "暗記"],
  理科: ["演習", "暗記", "実験復習"],
  社会: ["暗記", "地図", "まとめ"],
};

const REVIEW_TASKS = ["復習", "総復習", "確認", "間違えたところ"];

const LEGACY_MODE_MAP: Record<string, StudyMode> = {
  normal: "self_study",
  pre_test: "top_grade",
  intensive: "serious",
  certification: "serious",
  review: "light",
};

export function normalizeMode(mode: string): StudyMode {
  if (mode in MODE_CYCLE) return mode as StudyMode;
  return LEGACY_MODE_MAP[mode] ?? "self_study";
}

const STUDY_MIN = 15;
const STUDY_MAX = 90;
const REWARD_MIN = 5;
const REWARD_MAX = 10;

function roundToNiceMinutes(value: number): number {
  if (value <= 5) return Math.max(5, Math.round(value));
  return Math.round(value / 5) * 5;
}

/** モード比率に沿ったキリのいい交互時間（モード別フリータイム上限あり） */
export function rhythmFromRatio(mode: StudyMode, studyMinutes: number): number {
  const ratio = MODE_STUDY_REWARD_RATIO[mode];
  const raw = roundToNiceMinutes((studyMinutes / ratio.study) * ratio.reward);
  return Math.max(
    REWARD_MIN,
    Math.min(getRewardCapForMode(mode), raw)
  );
}

/** 目標学習時間だけからモード比率で自由時間総量を算出 */
export function rewardFromStudyRatio(
  mode: StudyMode,
  studyMinutes: number
): number {
  return rhythmFromRatio(mode, studyMinutes);
}

/** これから挟むフリータイムの回数（ロードマップと同じ分割ロジック） */
export function countRemainingRewardSlots(
  remainingStudyMinutes: number,
  remainingReward: number,
  rhythm: RhythmState,
  mode: StudyMode
): number {
  return planStudyBlocksForRewards(
    remainingStudyMinutes,
    remainingReward,
    rhythm.studyMinutes,
    mode
  ).length;
}

/**
 * 全ての勉強の間に5分以上のフリータイムを挟めるか判定し、
 * 足りない場合はユーザー設定の自由時間を無視してモード比率で再計算
 */
export function resolveEffectiveRewardBudget(
  mode: StudyMode,
  studyBudget: number,
  userRewardBudget: number,
  _rhythm: RhythmState
): number {
  return userRewardBudget;
}

export function getBaselineRhythm(mode: StudyMode): RhythmState {
  const base = MODE_BASELINE[mode];
  return {
    studyMinutes: base.studyMinutes,
    rewardMinutes: base.rewardMinutes,
    consecutiveTough: 0,
  };
}

/** 目標勉強・自由時間とモード比率から最適な交互リズムを決める */
export function optimizeRhythmForBudget(
  mode: StudyMode,
  studyBudget: number,
  rewardBudget: number
): RhythmState {
  const base = getBaselineRhythm(mode);
  let study = base.studyMinutes;
  let reward = rhythmFromRatio(mode, study);

  while (study > studyBudget && study > STUDY_MIN) {
    study = Math.max(STUDY_MIN, roundToNiceMinutes(study * 0.75));
    reward = rhythmFromRatio(mode, study);
  }
  while (reward > rewardBudget && reward > REWARD_MIN) {
    reward = Math.max(REWARD_MIN, roundToNiceMinutes(reward * 0.75));
    study = roundToNiceMinutes(
      (reward / MODE_STUDY_REWARD_RATIO[mode].reward) *
        MODE_STUDY_REWARD_RATIO[mode].study
    );
  }

  study = Math.min(study, Math.max(STUDY_MIN, studyBudget));

  const draft: RhythmState = {
    studyMinutes: study,
    rewardMinutes: reward,
    consecutiveTough: 0,
  };
  const effectiveReward = resolveEffectiveRewardBudget(
    mode,
    studyBudget,
    rewardBudget,
    draft
  );
  const timing = getScheduleHeadTiming(
    studyBudget,
    effectiveReward,
    study,
    mode
  );

  return {
    studyMinutes: timing.studyMinutes,
    rewardMinutes: timing.rewardMinutes,
    consecutiveTough: 0,
  };
}

export function pickTask(subjectName: string, units: string[]): string {
  const allowed = filterUnits(units);
  if (allowed.length > 0) {
    return allowed[Math.floor(Math.random() * allowed.length)];
  }
  const suffixes = TASK_SUFFIX[subjectName] ?? ["学習"];
  return suffixes[Math.floor(Math.random() * suffixes.length)];
}

export function sortSubjects(subjects: SubjectConfig[]): SubjectConfig[] {
  return [...subjects];
}

export function pickNextSubject(
  profile: UserProfile,
  sessionCount: number,
  activeSubjectIds?: string[]
): SubjectConfig {
  let subjects = sortSubjects(profile.subjects);
  if (activeSubjectIds && activeSubjectIds.length > 0) {
    const allowed = new Set(activeSubjectIds);
    subjects = subjects.filter((s) => allowed.has(s.id));
  }
  if (subjects.length === 0) {
    return {
      id: "fallback",
      name: "学習",
      units: [],
      strength: "normal",
    };
  }
  return subjects[sessionCount % subjects.length];
}

export function computeRewardMinutes(
  rhythm: RhythmState,
  remainingReward: number,
  remainingStudy: number | undefined,
  mode: StudyMode
): number {
  if (remainingReward <= 0) return 0;

  const rewardCap = getRewardCapForMode(mode);

  if (remainingStudy === undefined || remainingStudy <= 0) {
    return Math.min(rhythm.rewardMinutes, remainingReward, rewardCap);
  }

  const rewardSlots = countRemainingRewardSlots(
    remainingStudy,
    remainingReward,
    rhythm,
    mode
  );
  if (rewardSlots <= 0) return 0;

  const blocks = planRewardBlockMinutes(remainingReward, rewardSlots, mode);
  const minutes = blocks[0] ?? rhythm.rewardMinutes;
  return Math.max(REWARD_MIN, Math.min(rewardCap, minutes, remainingReward));
}

export function peekNextSubjectName(
  profile: UserProfile,
  plan: DailyPlan,
  todaySubjectIds: string[]
): string | null {
  const remaining = plan.targetStudyMinutes - plan.studyDoneMinutes;
  if (remaining <= 0) return null;

  const activeIds = plan.todaySubjectIds ?? todaySubjectIds;
  const { isReview } = computeNextStudyMinutes(plan.rhythm, remaining);
  const subject = isReview
    ? pickNextSubject(profile, 0, activeIds)
    : pickNextSubject(profile, plan.sessionCount + 1, activeIds);
  return subject.name;
}

export function pickNextDesire(
  desires: UserDesire[],
  sessionCount: number
): UserDesire {
  const list =
    desires.length > 0 ? desires : [{ id: "free", label: "自由時間" }];
  return list[sessionCount % list.length];
}

export function buildStudyBlock(
  subject: SubjectConfig,
  minutes: number,
  sessionCount: number,
  _isReview = false
): ScheduleBlock {
  const label = `${subject.name} ${minutes}分`;

  return {
    id: `study-${sessionCount}-${Date.now()}`,
    type: "study",
    label,
    subjectId: subject.id,
    cycleIndex: sessionCount,
    startMinute: 0,
    endMinute: minutes,
    durationMinutes: minutes,
  };
}

/** 報酬表示は具体名（TikTok等）ではなくフリータイムに統一 */
export function formatRewardLabel(
  minutes: number,
  sessionCount = 0
): string {
  const locale = getI18nLocale();
  if (minutes <= 0) return translate("roadmap.freeTime", undefined, locale);
  const variants = [
    translate("roadmap.freeTimeMinutes", { n: minutes }, locale),
    translate("roadmap.freeTime", undefined, locale),
    translate("roadmap.freeTimeMinutes", { n: minutes }, locale),
  ];
  return variants[sessionCount % variants.length];
}

export function buildRewardBlock(
  minutes: number,
  sessionCount: number
): ScheduleBlock {
  const label = formatRewardLabel(minutes, sessionCount);
  return {
    id: `reward-${sessionCount}-${Date.now()}`,
    type: "reward",
    label,
    cycleIndex: sessionCount,
    startMinute: 0,
    endMinute: minutes,
    durationMinutes: minutes,
  };
}

export function computeNextStudyMinutes(
  rhythm: RhythmState,
  remainingStudyMinutes: number
): { minutes: number; isReview: boolean } {
  if (remainingStudyMinutes <= 0) {
    return { minutes: 0, isReview: false };
  }

  const blocks = planStudyBlockMinutes(
    remainingStudyMinutes,
    rhythm.studyMinutes
  );
  if (blocks.length === 0) {
    return { minutes: 0, isReview: false };
  }

  const minutes = blocks[0];
  const isReview =
    blocks.length === 1 &&
    remainingStudyMinutes < Math.max(ROADMAP_STUDY_MIN, rhythm.studyMinutes);

  return { minutes, isReview };
}

export function rhythmHint(rhythm: RhythmState): string {
  return translate(
    "roadmap.rhythmHint",
    { study: rhythm.studyMinutes, reward: rhythm.rewardMinutes },
    getI18nLocale()
  );
}

export function logEntryFromBlock(block: ScheduleBlock): SessionLogEntry {
  return {
    id: block.id,
    type: block.type,
    label: block.label,
    durationMinutes: block.durationMinutes,
  };
}
