import { getRemainingRewardMinutes, getRemainingStudyMinutes } from "./planGenerator";
import {
  applyRoadmapMinutesForStep,
  buildProjectedSchedule,
  isStudyRewardScheduleFeasible,
  PlannedSegment,
} from "./roadmapPlanner";
import {
  getBaselineRhythm,
  normalizeMode,
  optimizeRhythmForBudget,
  resolveEffectiveRewardBudget,
} from "./rhythmCoach";
import { alignPlanTargetsWithFilter } from "./scheduleTotals";
import type { StudyTension } from "./studyTension";
import {
  usesOpenEndedStudyRamp,
  getModeForTension,
  getPlanScheduleMode,
} from "./studyTension";
import {
  DailyPlan,
  MODE_BASELINE,
  MODE_STUDY_REWARD_RATIO,
  ScheduleBlock,
  StudyMode,
  UserProfile,
} from "./types";

/** とりあえずはじめる＋嫌系/普通テンション時の段階的勉強時間（1ブロック目→上限まで +10分、上限到達後は維持） */
export const OPEN_ENDED_RAMP_START_MINUTES = 20;
/** 普通テンション時の最初の勉強ブロック */
export const OPEN_ENDED_RAMP_NORMAL_START_MINUTES = 30;
/** 勉強ブロックを増やす刻み（分） */
export const OPEN_ENDED_RAMP_STEP_MINUTES = 10;

/** ルール説明（UI・デバッグ用） */
export function describeOpenEndedStudyRamp(
  tension: StudyTension | null | undefined,
  mode: StudyMode = "self_study"
): string {
  if (!usesOpenEndedStudyRamp(tension)) {
    const baseline = getOpenEndedRampBaselineStudyMinutes(mode);
    return `やる気があるときは最初から${baseline}分で一定です`;
  }
  const start = getOpenEndedRampStartMinutes(tension);
  const cap = getOpenEndedRampBaselineStudyMinutes(
    getModeForTension(tension)
  );
  const mid =
    start + OPEN_ENDED_RAMP_STEP_MINUTES < cap
      ? `${start + OPEN_ENDED_RAMP_STEP_MINUTES}`
      : null;
  const steps = [String(start), mid, String(cap)].filter(
    (value, index, arr) => value && arr.indexOf(value) === index
  );
  return `${steps.join("→")}分と段階的に増やし、${cap}分に達したら以降はずっと${cap}分で一定のサイクルを続けます`;
}

export function getOpenEndedRampStartMinutes(
  tension: StudyTension | null | undefined
): number {
  if (tension === "normal") return OPEN_ENDED_RAMP_NORMAL_START_MINUTES;
  return OPEN_ENDED_RAMP_START_MINUTES;
}

export function getOpenEndedRampBaselineStudyMinutes(mode: StudyMode): number {
  return MODE_BASELINE[normalizeMode(mode)].studyMinutes;
}

export function getOpenEndedRampStudyMinutes(
  studyBlockIndex: number,
  baselineStudyMinutes: number,
  startMinutes: number = OPEN_ENDED_RAMP_START_MINUTES
): number {
  const ramped = startMinutes + studyBlockIndex * OPEN_ENDED_RAMP_STEP_MINUTES;
  return Math.min(ramped, baselineStudyMinutes);
}

export function countCompletedStudyBlocks(plan: DailyPlan): number {
  return plan.log.filter((entry) => entry.type === "study").length;
}

export function resolveOpenEndedStudyTension(
  plan: DailyPlan
): StudyTension | null {
  if (plan.studyTension) return plan.studyTension;
  if (!plan.openEnded) return null;
  const bonus = plan.tensionBonusMinutes ?? 0;
  if (bonus >= 20) return "very_averse";
  if (bonus >= 10) return "averse";
  return null;
}

/** 段階的ランプの上限モード（テンション優先。予算計算と実ブロックで共通） */
export function openEndedRampBaselineMode(plan: DailyPlan): StudyMode {
  const tension = resolveOpenEndedStudyTension(plan);
  return tension ? getModeForTension(tension) : normalizeMode(plan.mode);
}

export function getOpenEndedRampBaselineForPlan(plan: DailyPlan): number {
  return getOpenEndedRampBaselineStudyMinutes(openEndedRampBaselineMode(plan));
}

export function shouldApplyOpenEndedStudyRamp(plan: DailyPlan): boolean {
  return (
    isOpenEndedPlan(plan) &&
    usesOpenEndedStudyRamp(resolveOpenEndedStudyTension(plan))
  );
}

export function nextOpenEndedRampStudyBlockIndex(
  plan: DailyPlan,
  currentBlock?: ScheduleBlock | null
): number {
  let index = countCompletedStudyBlocks(plan);
  if (currentBlock?.type === "study") {
    index += 1;
  }
  return index;
}

export function effectiveRampStudyBlockIndex(
  _plan: DailyPlan,
  globalStudyBlockIndex: number
): number {
  // 段階的上昇はセッション全体で1回だけ。サイクル延長ではリセットしない
  return globalStudyBlockIndex;
}

/** ランプ適用時の先頭勉強ブロック長を rhythm に反映 */
export function applyOpenEndedRampRhythm(
  plan: DailyPlan,
  currentBlock?: ScheduleBlock | null
): DailyPlan {
  if (!shouldApplyOpenEndedStudyRamp(plan)) return plan;

  const tension = resolveOpenEndedStudyTension(plan);
  const baseline = getOpenEndedRampBaselineForPlan(plan);
  const startMinutes = getOpenEndedRampStartMinutes(tension);
  const index = effectiveRampStudyBlockIndex(
    plan,
    nextOpenEndedRampStudyBlockIndex(plan, currentBlock)
  );

  return {
    ...plan,
    rhythm: {
      ...plan.rhythm,
      studyMinutes: getOpenEndedRampStudyMinutes(index, baseline, startMinutes),
    },
  };
}

export function applyOpenEndedStudyRampToSegments(
  plan: DailyPlan,
  segments: PlannedSegment[],
  startStudyBlockIndex: number
): PlannedSegment[] {
  if (!shouldApplyOpenEndedStudyRamp(plan)) return segments;

  const tension = resolveOpenEndedStudyTension(plan);
  const startMinutes = getOpenEndedRampStartMinutes(tension);
  const baseline = getOpenEndedRampBaselineForPlan(plan);
  let globalStudyIndex = startStudyBlockIndex;

  return segments.map((segment) => {
    if (segment.type !== "study") return segment;
    const index = effectiveRampStudyBlockIndex(plan, globalStudyIndex);
    globalStudyIndex += 1;
    const minutes = getOpenEndedRampStudyMinutes(
      index,
      baseline,
      startMinutes
    );
    return { ...segment, minutes };
  });
}

/** 1サイクルあたりのフリータイム回数（勉強の合間） */
export const OPEN_ENDED_REWARD_COUNT = 2;

/** 1サイクルあたりの勉強ブロック数（フリータイム OPEN_ENDED_REWARD_COUNT 回の前後） */
export function openEndedStudyBlocksPerCycle(): number {
  return OPEN_ENDED_REWARD_COUNT + 1;
}

/** セッション最初の1サイクル分（段階的ランプ: 例 20+30+40=90） */
export function sumOpenEndedFirstCycleStudyMinutes(
  tension: StudyTension | null | undefined,
  mode: StudyMode
): number {
  const scheduleMode = tension ? getModeForTension(tension) : mode;
  const baseline = getOpenEndedRampBaselineStudyMinutes(scheduleMode);
  const start = getOpenEndedRampStartMinutes(tension);
  const blockCount = openEndedStudyBlocksPerCycle();
  let total = 0;
  for (let i = 0; i < blockCount; i++) {
    total += getOpenEndedRampStudyMinutes(i, baseline, start);
  }
  return total;
}

/** @deprecated sumOpenEndedFirstCycleStudyMinutes を使用 */
export const sumOpenEndedRampCycleStudyMinutes = sumOpenEndedFirstCycleStudyMinutes;

/** 2サイクル目以降の一定サイクル（上限分数×3ブロック: 例 40+40+40=120） */
export function sumOpenEndedConstantCycleStudyMinutes(
  tension: StudyTension | null | undefined,
  mode: StudyMode
): number {
  const cap = getOpenEndedRampBaselineStudyMinutes(
    tension ? getModeForTension(tension) : mode
  );
  return cap * openEndedStudyBlocksPerCycle();
}

function roundToNiceMinutes(value: number): number {
  return Math.max(0, Math.round(value / 5) * 5);
}

export const OPEN_ENDED_CYCLE_NOTICE_ID = "open-ended-cycle-notice";
export const OPEN_ENDED_CYCLE_NOTICE =
  "このサイクルで続けます。いつでも好きな時に終了できます。";

function countPlannedFreetimeSlots(segments: PlannedSegment[]): number {
  let seenStudy = false;
  let count = 0;
  for (const segment of segments) {
    if (segment.type === "study") seenStudy = true;
    else if (segment.type === "reward" && seenStudy) count += 1;
  }
  return count;
}

/** モード比率・リズムから2回フリータイム分のサイクル予算を算出 */
export function computeOpenEndedCycleBudget(
  mode: StudyMode,
  tension?: StudyTension | null,
  options?: { constantCycle?: boolean }
): {
  studyMinutes: number;
  rewardMinutes: number;
} {
  const rhythm = getBaselineRhythm(mode);
  const rewardSlotMinutes = applyRoadmapMinutesForStep(
    "reward",
    rhythm.rewardMinutes
  );
  const interReward = OPEN_ENDED_REWARD_COUNT * rewardSlotMinutes;
  const totalReward = interReward;

  if (tension && usesOpenEndedStudyRamp(tension)) {
    return {
      studyMinutes: options?.constantCycle
        ? sumOpenEndedConstantCycleStudyMinutes(tension, mode)
        : sumOpenEndedFirstCycleStudyMinutes(tension, mode),
      rewardMinutes: totalReward,
    };
  }

  const ratio = MODE_STUDY_REWARD_RATIO[mode];
  let studyTotal = roundToNiceMinutes(
    (totalReward * ratio.study) / ratio.reward
  );

  for (let attempt = 0; attempt < 40; attempt++) {
    if (
      isStudyRewardScheduleFeasible(studyTotal, totalReward, mode) &&
      countPlannedFreetimeSlots(
        buildProjectedSchedule(
          studyTotal,
          totalReward,
          rhythm.studyMinutes,
          mode,
          false
        )
      ) >= OPEN_ENDED_REWARD_COUNT
    ) {
      return { studyMinutes: studyTotal, rewardMinutes: totalReward };
    }
    studyTotal += 5;
  }

  return { studyMinutes: studyTotal, rewardMinutes: totalReward };
}

export function createOpenEndedDailyPlan(
  profile: UserProfile,
  tension?: StudyTension | null
): DailyPlan {
  const profileMode = normalizeMode(profile.mode);
  const planMode = tension ? getModeForTension(tension) : profileMode;
  const { studyMinutes, rewardMinutes } = computeOpenEndedCycleBudget(
    planMode,
    tension
  );
  const rhythm = optimizeRhythmForBudget(planMode, studyMinutes, rewardMinutes);
  const effectiveReward = resolveEffectiveRewardBudget(
    planMode,
    studyMinutes,
    rewardMinutes,
    rhythm
  );

  return alignPlanTargetsWithFilter({
    mode: planMode,
    targetStudyMinutes: studyMinutes,
    targetRewardMinutes: effectiveReward,
    rhythm,
    log: [],
    studyDoneMinutes: 0,
    rewardDoneMinutes: 0,
    sessionCount: 0,
    openEnded: true,
  });
}

/**
 * サイクル制の交互スケジュール。
 * 段階的上昇はセッション全体で1回のみ（globalStudyBlockIndex 0→1→2…）。
 * 2サイクル目以降も上限分数で一定（例: 40+10+40+10+40）。
 */
export function buildOpenEndedRampProjectedSchedule(
  plan: DailyPlan,
  remStudy: number,
  remReward: number,
  startStudyBlockIndex: number
): PlannedSegment[] {
  const tension = resolveOpenEndedStudyTension(plan);
  const scheduleMode = getPlanScheduleMode(plan);
  const rewardSlot = applyRoadmapMinutesForStep(
    "reward",
    getBaselineRhythm(scheduleMode).rewardMinutes
  );
  const baseline = getOpenEndedRampBaselineForPlan(plan);
  const startMinutes = getOpenEndedRampStartMinutes(tension);
  const blocksPerCycle = openEndedStudyBlocksPerCycle();

  const segments: PlannedSegment[] = [];
  let studyLeft = remStudy;
  let rewardLeft = remReward;
  let globalStudyIndex = startStudyBlockIndex;

  while (studyLeft > 0 && rewardLeft > 0) {
    for (let i = 0; i < blocksPerCycle && studyLeft > 0; i++) {
      const rampMinutes = getOpenEndedRampStudyMinutes(
        effectiveRampStudyBlockIndex(plan, globalStudyIndex),
        baseline,
        startMinutes
      );
      const studyMinutes = Math.min(rampMinutes, studyLeft);
      segments.push({ type: "study", minutes: studyMinutes });
      studyLeft -= studyMinutes;
      globalStudyIndex += 1;

      if (i < OPEN_ENDED_REWARD_COUNT) {
        if (rewardLeft <= 0) break;
        const rewardMinutes = Math.min(rewardSlot, rewardLeft);
        segments.push({ type: "reward", minutes: rewardMinutes });
        rewardLeft -= rewardMinutes;
      }
    }
    if (rewardLeft <= 0) break;
  }

  return segments;
}

/** サイクル完了後に次の2フリータイム分を積み増す */
export function extendOpenEndedCycle(plan: DailyPlan): DailyPlan {
  const tension = resolveOpenEndedStudyTension(plan);
  const budgetMode = openEndedRampBaselineMode(plan);
  const { studyMinutes, rewardMinutes } = computeOpenEndedCycleBudget(
    budgetMode,
    tension,
    { constantCycle: true }
  );
  const nextStudyTarget = plan.targetStudyMinutes + studyMinutes;
  const nextRewardTarget = plan.targetRewardMinutes + rewardMinutes;
  const rhythm = optimizeRhythmForBudget(
    budgetMode,
    nextStudyTarget - plan.studyDoneMinutes,
    nextRewardTarget - plan.rewardDoneMinutes
  );

  return applyOpenEndedRampRhythm({
    ...plan,
    targetStudyMinutes: nextStudyTarget,
    targetRewardMinutes: nextRewardTarget,
    rhythm,
    roadmapSteps: undefined,
  });
}

export function isOpenEndedPlan(plan: DailyPlan | null | undefined): boolean {
  return !!plan?.openEnded && !plan.openEndedFinished;
}

export function shouldExtendOpenEndedCycle(plan: DailyPlan): boolean {
  return (
    isOpenEndedPlan(plan) &&
    getRemainingStudyMinutes(plan) <= 0 &&
    getRemainingRewardMinutes(plan) <= 0
  );
}

/** クラウド復元用: 廃止フィールド除去・openEnded プラン正規化 */
export function normalizeOpenEndedPlan(plan: DailyPlan): DailyPlan {
  if (!plan.openEnded) return plan;
  const { openEndedRampStudyOffset: _legacyOffset, ...rest } = plan;
  return applyOpenEndedRampRhythm(rest);
}

function liveBlockMinutes(
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number
): number {
  if (!currentBlock) return 0;
  return Math.max(
    0,
    (currentBlock.durationMinutes * 60 - remainingSeconds) / 60
  );
}

/**
 * サイクル制ゲージ用：累計勉強・累計自由（進行中ブロック含む）。
 * 自由はテンション枠も含める。
 */
export function getOpenEndedCumulativeDigestMinutes(
  plan: DailyPlan,
  currentBlock: ScheduleBlock | null,
  remainingSeconds: number
): { studyMinutes: number; rewardMinutes: number } {
  let studyMinutes = plan.studyDoneMinutes;
  let rewardMinutes =
    plan.rewardDoneMinutes + (plan.tensionBonusDoneMinutes ?? 0);

  if (currentBlock?.type === "study") {
    studyMinutes += liveBlockMinutes(currentBlock, remainingSeconds);
  } else if (currentBlock?.type === "reward") {
    rewardMinutes += liveBlockMinutes(currentBlock, remainingSeconds);
  }

  return {
    studyMinutes: Math.round(studyMinutes),
    rewardMinutes: Math.round(rewardMinutes),
  };
}

function liveBlockElapsedMinutes(
  block: { durationMinutes: number },
  remainingSeconds: number
): number {
  return Math.max(
    0,
    Math.floor((block.durationMinutes * 60 - remainingSeconds) / 60)
  );
}

/** 終了ボタン用：進行中ブロックの経過分を含めて確定 */
export function finalizeOpenEndedPlan(
  plan: DailyPlan,
  currentBlock: {
    type: "study" | "reward";
    durationMinutes: number;
  } | null,
  remainingSeconds: number
): DailyPlan {
  let studyDoneMinutes = plan.studyDoneMinutes;
  let rewardDoneMinutes = plan.rewardDoneMinutes;

  if (currentBlock?.type === "study") {
    studyDoneMinutes += liveBlockElapsedMinutes(currentBlock, remainingSeconds);
  } else if (currentBlock?.type === "reward") {
    rewardDoneMinutes += liveBlockElapsedMinutes(currentBlock, remainingSeconds);
  }

  return {
    ...plan,
    openEnded: false,
    openEndedFinished: true,
    studyDoneMinutes,
    rewardDoneMinutes,
    targetStudyMinutes: studyDoneMinutes,
    targetRewardMinutes: rewardDoneMinutes,
  };
}
