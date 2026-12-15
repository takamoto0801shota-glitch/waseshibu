import { TENSION_BONUS_STEP_ID } from "./tensionBonus";
import { DailyPlan, RoadmapStep, StudyMode } from "./types";

/** 勉強ブロックの最小（最後の詰め込みはこれ未満も可） */
export const ROADMAP_STUDY_MIN = 15;
/** 先頭以外の勉強ブロック目安（非推奨・後方互換） */
export const ROADMAP_STUDY_TAIL = 20;
/** 得意・苦手科目があるとき、先頭ブロックへ足す分数 */
export const STRENGTH_BLOCK_EXTRA_MINUTES = 10;

/** 軽めモード専用の先頭10分フリータイムは廃止（テンション枠20分に統一） */
export const LIGHT_MODE_PRE_STUDY_REWARD = 10;
export const PRE_STUDY_REWARD_STEP_ID = "proj-pre-study-reward";
export const MERGED_REWARD_STEP_ID = "merged-reward";
export const ROADMAP_REWARD_MIN = 5;
/** 動的リズム調整時のフリータイム上限（ロードマップ均等分割とは別） */
export const ROADMAP_REWARD_MAX = 10;
export const ROADMAP_REWARD_PREFERRED = 10;

/** ロードマップ・動的リズムのフリータイム上限 */
export function getRewardCapForMode(_mode: StudyMode): number {
  return ROADMAP_REWARD_MAX;
}

/**
 * 生成後フィルター：ロードマップのフリータイムが10分超なら10分に丸める。
 * 均等分割・交互構造などの生成ロジックには触れない。
 */
export function filterRoadmapRewardMinutes(minutes: number): number {
  if (minutes <= 0) return 0;
  return Math.min(minutes, ROADMAP_REWARD_MAX);
}

/** 生成後フィルターをセグメント列へ適用（テンション枠などは呼び出し側で除外） */
export function applyRoadmapRewardFilterToSegments(
  segments: PlannedSegment[]
): PlannedSegment[] {
  return segments.map((segment) =>
    segment.type === "reward"
      ? { ...segment, minutes: filterRoadmapRewardMinutes(segment.minutes) }
      : segment
  );
}

/** 10分単位へ四捨五入（12→10, 18→20）。生成ロジックには触れない後段フィルター */
export function roundRoadmapMinutesToNearestTen(minutes: number): number {
  if (minutes <= 0) return 0;
  const rounded = Math.round(minutes / 10) * 10;
  return rounded > 0 ? rounded : 10;
}

export function isRoadmapMinuteRoundingExempt(stepId?: string): boolean {
  return (
    stepId === TENSION_BONUS_STEP_ID ||
    stepId === MERGED_REWARD_STEP_ID ||
    stepId === PRE_STUDY_REWARD_STEP_ID
  );
}

/** ロードマップ表示・セッション共通の分数フィルター（上限→四捨五入） */
export function applyRoadmapMinutesForStep(
  type: "study" | "reward",
  minutes: number,
  stepId?: string,
  mode: StudyMode = "self_study"
): number {
  if (minutes <= 0) return 0;

  if (stepId && isRoadmapMinuteRoundingExempt(stepId)) {
    if (stepId === PRE_STUDY_REWARD_STEP_ID && mode === "light") {
      return LIGHT_MODE_PRE_STUDY_REWARD;
    }
    return minutes;
  }

  let filtered = minutes;
  if (type === "reward") {
    if (filtered > 0 && filtered < ROADMAP_REWARD_MIN) {
      filtered = ROADMAP_REWARD_MIN;
    }
    filtered = filterRoadmapRewardMinutes(filtered);
  }

  return roundRoadmapMinutesToNearestTen(filtered);
}

/** セグメント列へ表示フィルターを適用（フリータイム上限→10分単位四捨五入） */
export function applyRoadmapMinuteRoundingToSegments(
  segments: PlannedSegment[]
): PlannedSegment[] {
  return segments.map((segment) => ({
    ...segment,
    minutes: applyRoadmapMinutesForStep(segment.type, segment.minutes),
  }));
}

/** ロードマップ後段フィルター一式 */
export function applyRoadmapDisplayFilters(
  segments: PlannedSegment[]
): PlannedSegment[] {
  return applyRoadmapMinuteRoundingToSegments(
    applyRoadmapRewardFilterToSegments(segments)
  );
}

export function isRoadmapRewardCapExempt(stepId?: string): boolean {
  return (
    stepId === TENSION_BONUS_STEP_ID ||
    stepId === MERGED_REWARD_STEP_ID ||
    stepId === PRE_STUDY_REWARD_STEP_ID
  );
}

export interface PlannedSegment {
  type: "study" | "reward";
  minutes: number;
}

/** 隣り合うフリータイムを1つにまとめる（テンション統合など特殊ケースのみ） */
export function mergeAdjacentRewardSegments(
  segments: PlannedSegment[]
): PlannedSegment[] {
  const merged: PlannedSegment[] = [];

  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (segment.type === "reward" && last?.type === "reward") {
      last.minutes += segment.minutes;
      continue;
    }
    merged.push({ ...segment });
  }

  return merged;
}

export function mergeAdjacentRewardSteps(steps: RoadmapStep[]): RoadmapStep[] {
  const merged: RoadmapStep[] = [];
  const firstStudyIndex = steps.findIndex((step) => step.type === "study");

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const last = merged[merged.length - 1];
    const beforeFirstStudy = firstStudyIndex < 0 || i < firstStudyIndex;
    const canMergeHeadRewards =
      beforeFirstStudy ||
      step.id === TENSION_BONUS_STEP_ID ||
      step.id === PRE_STUDY_REWARD_STEP_ID ||
      step.id === MERGED_REWARD_STEP_ID ||
      last?.id === TENSION_BONUS_STEP_ID ||
      last?.id === PRE_STUDY_REWARD_STEP_ID ||
      last?.id === MERGED_REWARD_STEP_ID;

    if (
      step.type === "reward" &&
      last?.type === "reward" &&
      last.status === step.status &&
      canMergeHeadRewards
    ) {
      last.minutes = (last.minutes ?? 0) + (step.minutes ?? 0);
      last.label = fixRewardLabel(last.minutes);
      last.id = MERGED_REWARD_STEP_ID;
      continue;
    }
    merged.push({ ...step });
  }

  return merged;
}

export function isMergedRewardId(id: string): boolean {
  return id === MERGED_REWARD_STEP_ID;
}

function roundToNiceMinutes(value: number): number {
  if (value <= 5) return Math.max(5, Math.round(value));
  return Math.round(value / 5) * 5;
}

/**
 * 総勉強時間を均等分割する。
 * 例: 120分×4ブロック → 30, 30, 30, 30
 */
export function distributeStudyMinutesEvenly(
  total: number,
  count: number
): number[] | null {
  if (count < 1 || total <= 0) return null;
  if (count === 1) return [total];

  const base = Math.floor(total / count);
  const remainder = total % count;
  const blocks = Array.from(
    { length: count },
    (_, index) => base + (index < remainder ? 1 : 0)
  );
  const last = blocks.length - 1;

  if (
    blocks.some((minutes, index) => {
      const isLast = index === last;
      return minutes <= 0 || (!isLast && minutes < ROADMAP_STUDY_MIN);
    })
  ) {
    return null;
  }

  return blocks;
}

/** @deprecated distributeStudyMinutesEvenly を使用 */
export function distributeStudyMinutesFirstLongest(
  total: number,
  count: number
): number[] | null {
  return distributeStudyMinutesEvenly(total, count);
}

/** 得意・苦手があるときだけ先頭ブロックを約10分伸ばす */
export function applyStrengthBlockExtension(
  blocks: number[],
  enabled: boolean
): number[] {
  if (!enabled || blocks.length < 2) return [...blocks];

  const extra = STRENGTH_BLOCK_EXTRA_MINUTES;
  const last = blocks.length - 1;
  if (blocks[last] - extra < ROADMAP_STUDY_MIN) return [...blocks];

  const next = [...blocks];
  next[0] += extra;
  next[last] -= extra;
  return next;
}

/** Step4: 総自由時間をスロットへ均等分割（合計は必ず totalReward、削らない） */
export function planRewardBlockMinutes(
  totalReward: number,
  rewardSlots: number,
  _mode?: StudyMode
): number[] {
  if (rewardSlots <= 0 || totalReward <= 0) return [];

  const base = Math.floor(totalReward / rewardSlots);
  const remainder = totalReward % rewardSlots;
  const blocks = Array.from({ length: rewardSlots }, () => base);
  for (let i = 0; i < remainder; i++) {
    blocks[i] += 1;
  }

  if (blocks.some((minutes) => minutes < ROADMAP_REWARD_MIN)) return [];
  if (blocks.reduce((sum, minutes) => sum + minutes, 0) !== totalReward) {
    return [];
  }

  return blocks;
}

/**
 * 勉強ブロック数とフリータイム均等分割の両方を満たす分割を選ぶ。
 * 自由時間がある場合は必ず2ブロック以上の勉強（勉強→自由→勉強を保証）。
 */
/** 勉強ブロック数の候補（多すぎる分割を避け、比率とリズムに合わせる） */
function studyBlockCountCandidates(
  totalStudy: number,
  totalReward: number,
  preferredSize: number
): number[] {
  const maxBlocks = Math.floor(totalStudy / ROADMAP_STUDY_MIN);
  if (maxBlocks < 2) return [1];

  const rewardDrivenBlocks = Math.min(
    maxBlocks,
    Math.max(2, Math.ceil(totalReward / ROADMAP_REWARD_MAX) + 1)
  );
  const preferredBlocks = Math.max(
    2,
    Math.min(maxBlocks, Math.round(totalStudy / Math.max(preferredSize, ROADMAP_STUDY_MIN)))
  );

  const counts = [
    rewardDrivenBlocks,
    preferredBlocks,
    Math.max(rewardDrivenBlocks, preferredBlocks),
    ...Array.from({ length: maxBlocks - 1 }, (_, index) => maxBlocks - index),
  ];

  return [...new Set(counts)].filter((count) => count >= 2 && count <= maxBlocks);
}

export function planStudyBlocksForRewards(
  totalStudy: number,
  totalReward: number,
  preferredSize: number,
  _mode: StudyMode,
  extendForStrength = false
): number[] {
  if (totalStudy <= 0) return [];

  if (totalReward <= 0) {
    const single = distributeStudyMinutesEvenly(totalStudy, 1);
    return single ?? [totalStudy];
  }

  for (const count of studyBlockCountCandidates(
    totalStudy,
    totalReward,
    preferredSize
  )) {
    const rewardSlots = count - 1;
    const rewards = planRewardBlockMinutes(totalReward, rewardSlots);
    if (rewards.length !== rewardSlots) continue;

    const studyBlocks = distributeStudyMinutesEvenly(totalStudy, count);
    if (!studyBlocks) continue;

    return applyStrengthBlockExtension(studyBlocks, extendForStrength);
  }

  const twoBlockFallback = distributeStudyMinutesEvenly(totalStudy, 2);
  if (twoBlockFallback && planRewardBlockMinutes(totalReward, 1).length === 1) {
    return applyStrengthBlockExtension(twoBlockFallback, extendForStrength);
  }

  return [totalStudy];
}

/** 目標勉強時間をブロックに均等分割 */
export function planStudyBlockMinutes(
  totalStudy: number,
  preferredSize: number,
  extendForStrength = false
): number[] {
  if (totalStudy <= 0) return [];

  const maxBlocks = Math.max(1, Math.floor(totalStudy / ROADMAP_STUDY_MIN));
  for (let count = maxBlocks; count >= 1; count--) {
    const blocks = distributeStudyMinutesEvenly(totalStudy, count);
    if (blocks) {
      return applyStrengthBlockExtension(blocks, extendForStrength);
    }
  }

  if (totalStudy <= Math.max(ROADMAP_STUDY_MIN, roundToNiceMinutes(preferredSize))) {
    return [roundToNiceMinutes(totalStudy)];
  }

  return [Math.max(ROADMAP_STUDY_MIN, roundToNiceMinutes(totalStudy))];
}

function interRewardBudget(
  remReward: number,
  _mode: StudyMode,
  includePreStudyReward: boolean
): number {
  if (includePreStudyReward) {
    return Math.max(0, remReward - LIGHT_MODE_PRE_STUDY_REWARD);
  }
  return remReward;
}

/** 勉強・フリータイム予算で交互ロードマップが組めるか */
export function isStudyRewardScheduleFeasible(
  studyMinutes: number,
  rewardMinutes: number,
  mode: StudyMode
): boolean {
  if (studyMinutes <= 0) return false;
  if (rewardMinutes <= 0) return false;

  const includePreStudy = false;
  const interReward = interRewardBudget(rewardMinutes, mode, includePreStudy);
  const studyBlocks = planStudyBlocksForRewards(
    studyMinutes,
    interReward,
    45,
    mode
  );

  if (studyBlocks.length < 2) return false;

  const slots = studyBlocks.length - 1;
  const rewards = planRewardBlockMinutes(interReward, slots, mode);
  if (rewards.length !== slots) return false;
  if (rewards.reduce((sum, minutes) => sum + minutes, 0) !== interReward) {
    return false;
  }

  return validateAlternatingSchedule(
    buildSegmentsFromBlocks(studyBlocks, rewards, false),
    true
  );
}

function buildSegmentsFromBlocks(
  studyBlocks: number[],
  rewardBlocks: number[],
  includePreStudyReward: boolean
): PlannedSegment[] {
  const segments: PlannedSegment[] = [];
  if (includePreStudyReward) {
    segments.push({ type: "reward", minutes: LIGHT_MODE_PRE_STUDY_REWARD });
  }
  for (let i = 0; i < studyBlocks.length; i++) {
    segments.push({ type: "study", minutes: studyBlocks[i] });
    if (i < studyBlocks.length - 1 && i < rewardBlocks.length) {
      segments.push({ type: "reward", minutes: rewardBlocks[i] });
    }
  }
  return segments;
}

/**
 * Astrofocus ロードマップの交互構造を検証。
 * requireReward=true のとき、自由時間が無い・勉強が連続するのはバグ。
 */
export function validateAlternatingSchedule(
  segments: PlannedSegment[],
  requireReward: boolean
): boolean {
  const studySegments = segments.filter((segment) => segment.type === "study");
  const interRewardSegments = segments.filter(
    (segment) => segment.type === "reward"
  );

  if (studySegments.length === 0) return false;
  if (requireReward && interRewardSegments.length === 0) return false;

  for (let i = 0; i < segments.length - 1; i++) {
    if (segments[i].type === "study" && segments[i + 1].type === "study") {
      return false;
    }
  }

  const studyOnly = segments.filter((segment) => segment.type === "study");
  if (
    requireReward &&
    studyOnly.length > 1 &&
    !segments.some((segment) => segment.type === "reward")
  ) {
    return false;
  }

  return true;
}

/** テンション由来のボーナスフリータイムが未完了か（今日の時間には含めない） */
export function shouldIncludeTensionBonus(plan: DailyPlan): boolean {
  const total = plan.tensionBonusMinutes ?? 0;
  const done = plan.tensionBonusDoneMinutes ?? 0;
  return total > 0 && done < total;
}

/** 軽めモードの先頭10分フリータイムは廃止 */
export function shouldIncludePreStudyReward(_plan: DailyPlan): boolean {
  return false;
}

/** Step5: 勉強→自由→勉強…の交互スケジュールを組み立てる */
export function buildProjectedSchedule(
  remStudy: number,
  remReward: number,
  preferredStudySize: number,
  mode: StudyMode,
  includePreStudyReward = false,
  extendForStrength = false
): PlannedSegment[] {
  const interReward = interRewardBudget(remReward, mode, includePreStudyReward);

  const studyBlocks = planStudyBlocksForRewards(
    remStudy,
    interReward,
    preferredStudySize,
    mode,
    extendForStrength
  );
  const rewardBlocks = planRewardBlockMinutes(
    interReward,
    Math.max(0, studyBlocks.length - 1),
    mode
  );

  const segments = buildSegmentsFromBlocks(
    studyBlocks,
    rewardBlocks,
    includePreStudyReward
  );

  const requireReward = interReward > 0;
  if (
    remStudy > 0 &&
    requireReward &&
    !validateAlternatingSchedule(segments, true)
  ) {
    const fallbackStudy = distributeStudyMinutesEvenly(remStudy, 2) ?? [
      Math.max(ROADMAP_STUDY_MIN, Math.floor(remStudy / 2)),
      remStudy - Math.max(ROADMAP_STUDY_MIN, Math.floor(remStudy / 2)),
    ];
    const fallbackRewards = planRewardBlockMinutes(interReward, 1, mode);
    const fallback = buildSegmentsFromBlocks(
      applyStrengthBlockExtension(fallbackStudy, extendForStrength),
      fallbackRewards,
      includePreStudyReward
    );
    if (validateAlternatingSchedule(fallback, true)) {
      return mergeAdjacentRewardSegments(
        applyRoadmapDisplayFilters(fallback)
      );
    }
  }

  if (remStudy > 0 && requireReward) {
    validateAlternatingSchedule(segments, true);
  }

  return mergeAdjacentRewardSegments(applyRoadmapDisplayFilters(segments));
}

/** ロードマップ表示とコーチ文言で共有するスケジュールから先頭の勉強・休憩時間を取得 */
export function getScheduleHeadTiming(
  remStudy: number,
  remReward: number,
  preferredStudySize: number,
  mode: StudyMode,
  includePreStudyReward = false,
  extendForStrength = false
): { studyMinutes: number; rewardMinutes: number } {
  const segments = buildProjectedSchedule(
    remStudy,
    remReward,
    preferredStudySize,
    mode,
    includePreStudyReward,
    extendForStrength
  );
  const firstStudy = segments.find((segment) => segment.type === "study");
  const interReward = segments.find(
    (segment, index) =>
      segment.type === "reward" &&
      segments
        .slice(0, index)
        .some((before) => before.type === "study")
  );

  return {
    studyMinutes: firstStudy?.minutes ?? ROADMAP_STUDY_MIN,
    rewardMinutes:
      interReward?.minutes ??
      Math.min(ROADMAP_REWARD_PREFERRED, getRewardCapForMode(mode)),
  };
}

/** ユーザー設定の自由時間をそのまま採用（ロードマップで削らない） */
export function resolveScheduleRewardBudget(
  totalStudy: number,
  userRewardBudget: number,
  preferredStudySize: number,
  mode: StudyMode
): number {
  return userRewardBudget;
}

function fixStudyLabel(label: string, minutes: number): string {
  const base = label.replace(/\s*[（(][^）)]*[）)]\s*$/, "").trim();
  if (/\d+分/.test(base)) {
    return base.replace(/\d+分/, `${minutes}分`);
  }
  return `${base}${minutes}分`;
}

function fixRewardLabel(minutes: number): string {
  return minutes > 0 ? `フリータイム${minutes}分` : "フリータイム";
}

/** 生成済みロードマップへの後段フィルター（表示・セッション整合用） */
export function sanitizeRoadmapSteps(
  steps: RoadmapStep[],
  mode: StudyMode = "self_study"
): RoadmapStep[] {
  return steps.map((step) => {
    if (step.type === "goal" || step.type === "checkpoint") return step;

    let minutes = step.minutes;
    if (minutes === undefined) return step;

    if (step.type === "study") {
      minutes = applyRoadmapMinutesForStep("study", minutes, step.id, mode);
      return {
        ...step,
        minutes,
        label: fixStudyLabel(step.label, minutes),
      };
    }

    if (step.type === "reward") {
      minutes = applyRoadmapMinutesForStep("reward", minutes, step.id, mode);
      return {
        ...step,
        minutes,
        label: fixRewardLabel(minutes),
      };
    }

    return step;
  });
}
