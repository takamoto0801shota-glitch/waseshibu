import {
  applyRoadmapDisplayFilters,
  buildProjectedSchedule,
  LIGHT_MODE_PRE_STUDY_REWARD,
  mergeAdjacentRewardSegments,
  MERGED_REWARD_STEP_ID,
  PlannedSegment,
  PRE_STUDY_REWARD_STEP_ID,
  shouldIncludePreStudyReward,
  shouldIncludeTensionBonus,
} from "./roadmapPlanner";
import { normalizeMode, optimizeRhythmForBudget } from "./rhythmCoach";
import {
  applyOpenEndedStudyRampToSegments,
  buildOpenEndedRampProjectedSchedule,
  countCompletedStudyBlocks,
  shouldApplyOpenEndedStudyRamp,
} from "./openEndedPlan";
import { validateAlternatingSchedule } from "./roadmapPlanner";
import { isPlanComplete } from "./planGenerator";
import {
  isTensionBonusBlockId,
  TENSION_BONUS_STEP_ID,
  getPlanScheduleMode,
} from "./studyTension";
import { DailyPlan, RoadmapStep, ScheduleBlock } from "./types";

function simplifySessionLabel(
  label: string,
  type: "study" | "reward"
): string {
  if (type === "reward") {
    const m = label.match(/(\d+)分/);
    return m ? `フリータイム${m[1]}分` : "フリータイム";
  }
  return label.replace(/（[^）]+）$/, "").replace(/\s+/g, "");
}

export function sameRoadmapStepIds(
  a: RoadmapStep[],
  b: RoadmapStep[]
): boolean {
  if (a.length !== b.length) return false;
  const bIds = new Set(b.map((step) => step.id));
  return a.every((step) => bIds.has(step.id));
}

/** 保存済み steps と同期結果の進捗だけ比較（並び・id は同一前提） */
export function roadmapStepsNeedProgressSync(
  saved: RoadmapStep[],
  synced: RoadmapStep[]
): boolean {
  if (saved.length !== synced.length) return false;
  return saved.some((step, index) => {
    const other = synced[index];
    return (
      step.id !== other.id ||
      step.status !== other.status ||
      (step.status === "done" && step.minutes !== other.minutes)
    );
  });
}

/** AI ラベル取得前後でユーザー編集が入っていないか */
export function roadmapStepsMatchSnapshot(
  current: RoadmapStep[],
  snapshot: Array<Pick<RoadmapStep, "id" | "minutes" | "label" | "status">>
): boolean {
  if (current.length !== snapshot.length) return false;
  return current.every((step, index) => {
    const other = snapshot[index];
    return (
      step.id === other.id &&
      step.minutes === other.minutes &&
      step.label === other.label &&
      step.status === other.status
    );
  });
}

/** セッション中の表示用: 保存済みロードマップの並びを保ち、ログと currentBlock から進捗だけ反映 */
export function applySessionRoadmapDisplay(
  savedSteps: RoadmapStep[],
  plan: DailyPlan,
  currentBlock: ScheduleBlock | null
): RoadmapStep[] {
  let studySkip = (plan.log ?? []).filter((entry) => entry.type === "study").length;
  let rewardSkip = (plan.log ?? []).filter((entry) => entry.type === "reward").length;
  const studyLog = (plan.log ?? []).filter((entry) => entry.type === "study");
  const rewardLog = (plan.log ?? []).filter((entry) => entry.type === "reward");
  let studyLogIndex = 0;
  let rewardLogIndex = 0;
  let markedCurrent = false;

  const steps = savedSteps.map((step) => {
    if (step.type === "checkpoint" || step.type === "goal") {
      return step;
    }

    if (step.type !== "study" && step.type !== "reward") {
      return step;
    }

    if (step.id === TENSION_BONUS_STEP_ID) {
      if (rewardSkip > 0) {
        rewardSkip -= 1;
        const entry = rewardLog[rewardLogIndex++];
        return {
          ...step,
          status: "done" as const,
          minutes: entry?.durationMinutes ?? step.minutes,
        };
      }
      if (!shouldIncludeTensionBonus(plan)) {
        return step;
      }
      const minutes =
        (plan.tensionBonusMinutes ?? 0) -
        (plan.tensionBonusDoneMinutes ?? 0);
      if (minutes <= 0) {
        return { ...step, status: "done" as const };
      }
      if (
        !markedCurrent &&
        currentBlock &&
        (currentBlock.id === step.id || isTensionBonusBlockId(currentBlock.id))
      ) {
        markedCurrent = true;
        return {
          ...step,
          status: "current" as const,
          minutes: currentBlock.durationMinutes,
          label: simplifySessionLabel(currentBlock.label, "reward"),
        };
      }
      return { ...step, status: "upcoming" as const, minutes };
    }

    if (step.id === PRE_STUDY_REWARD_STEP_ID) {
      if (rewardSkip > 0) {
        rewardSkip -= 1;
        rewardLogIndex += 1;
        return { ...step, status: "done" as const };
      }
      if (!shouldIncludePreStudyReward(plan)) {
        return step;
      }
      if (!markedCurrent && currentBlock?.id === step.id) {
        markedCurrent = true;
        return {
          ...step,
          status: "current" as const,
          minutes: currentBlock.durationMinutes,
          label: simplifySessionLabel(currentBlock.label, "reward"),
        };
      }
      return { ...step, status: "upcoming" as const };
    }

    if (step.id === MERGED_REWARD_STEP_ID) {
      if (rewardSkip > 0) {
        rewardSkip -= 1;
        rewardLogIndex += 1;
        return { ...step, status: "done" as const };
      }
      const minutes = step.minutes ?? 0;
      if (minutes <= 0) {
        return { ...step, status: "done" as const };
      }
      if (!markedCurrent && currentBlock?.id === step.id) {
        markedCurrent = true;
        return {
          ...step,
          status: "current" as const,
          minutes: currentBlock.durationMinutes,
          label: simplifySessionLabel(currentBlock.label, "reward"),
        };
      }
      return { ...step, status: "upcoming" as const };
    }

    if (step.type === "study") {
      if (studySkip > 0) {
        studySkip -= 1;
        const entry = studyLog[studyLogIndex++];
        return {
          ...step,
          status: "done" as const,
          minutes: entry?.durationMinutes ?? step.minutes,
          label: entry
            ? simplifySessionLabel(entry.label, "study")
            : step.label,
        };
      }
      if (!markedCurrent && currentBlock?.type === "study") {
        markedCurrent = true;
        return {
          ...step,
          status: "current" as const,
          minutes: currentBlock.durationMinutes,
          label: simplifySessionLabel(currentBlock.label, "study"),
        };
      }
      return { ...step, status: "upcoming" as const };
    }

    if (rewardSkip > 0) {
      rewardSkip -= 1;
      const entry = rewardLog[rewardLogIndex++];
      return {
        ...step,
        status: "done" as const,
        minutes: entry?.durationMinutes ?? step.minutes,
        label: entry
          ? simplifySessionLabel(entry.label, "reward")
          : step.label,
      };
    }
    if (!markedCurrent && currentBlock?.type === "reward") {
      markedCurrent = true;
      return {
        ...step,
        status: "current" as const,
        minutes: currentBlock.durationMinutes,
        label: simplifySessionLabel(currentBlock.label, "reward"),
      };
    }
    return { ...step, status: "upcoming" as const };
  });

  const hasCurrent = steps.some((step) => step.status === "current");
  return steps.map((step) => {
    if (step.type !== "goal") return step;
    return {
      ...step,
      status:
        !hasCurrent && isPlanComplete(plan)
          ? ("current" as const)
          : ("upcoming" as const),
    };
  });
}

export function syncRoadmapStepProgress(
  order: RoadmapStep[],
  fresh: RoadmapStep[],
  plan?: DailyPlan | null
): RoadmapStep[] {
  if (!sameRoadmapStepIds(order, fresh)) return fresh;

  const freshById = new Map(fresh.map((step) => [step.id, step]));
  return order.map((prev) => {
    const step = freshById.get(prev.id);
    if (!step) return prev;

    if (prev.status === "upcoming" && step.status === "upcoming") {
      return {
        ...step,
        minutes: prev.minutes,
        label: prev.label,
      };
    }

    return step;
  });
}

export function canReorderRoadmapStep(step: RoadmapStep): boolean {
  if (step.id === TENSION_BONUS_STEP_ID || step.id === MERGED_REWARD_STEP_ID) {
    return false;
  }
  return (
    step.status === "upcoming" &&
    (step.type === "study" || step.type === "reward")
  );
}

export function reorderRoadmapSteps(
  steps: RoadmapStep[],
  fromIndex: number,
  toIndex: number
): RoadmapStep[] {
  if (fromIndex === toIndex) return steps;
  if (fromIndex < 0 || toIndex < 0) return steps;
  if (fromIndex >= steps.length || toIndex >= steps.length) return steps;

  const moving = steps[fromIndex];
  const target = steps[toIndex];
  if (!canReorderRoadmapStep(moving) || !canReorderRoadmapStep(target)) {
    return steps;
  }

  const next = [...steps];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

/** ロードマップの並び順から、まだ消化していないセグメントを返す */
export function remainingScheduleFromRoadmap(plan: DailyPlan): PlannedSegment[] {
  if (!plan.roadmapSteps?.length) return [];

  let studySkip = (plan.log ?? []).filter((entry) => entry.type === "study").length;
  let rewardSkip = (plan.log ?? []).filter((entry) => entry.type === "reward").length;

  const segments: PlannedSegment[] = [];
  for (const step of plan.roadmapSteps) {
    if (step.type !== "study" && step.type !== "reward") continue;

    if (step.id === TENSION_BONUS_STEP_ID) {
      if (rewardSkip > 0) {
        rewardSkip--;
        continue;
      }
      if (shouldIncludeTensionBonus(plan)) {
        const minutes =
          (plan.tensionBonusMinutes ?? 0) -
          (plan.tensionBonusDoneMinutes ?? 0);
        if (minutes > 0) {
          segments.push({ type: "reward", minutes });
        }
      }
      continue;
    }

    if (step.id === PRE_STUDY_REWARD_STEP_ID) {
      if (rewardSkip > 0) {
        rewardSkip--;
        continue;
      }
      if (shouldIncludePreStudyReward(plan)) {
        segments.push({
          type: "reward",
          minutes: LIGHT_MODE_PRE_STUDY_REWARD,
        });
      }
      continue;
    }

    if (step.id === MERGED_REWARD_STEP_ID) {
      if (rewardSkip > 0) {
        rewardSkip--;
        continue;
      }
      const minutes = step.minutes ?? 0;
      if (minutes > 0) {
        segments.push({ type: "reward", minutes });
      }
      continue;
    }

    if (step.type === "study" && studySkip > 0) {
      studySkip--;
      continue;
    }
    if (step.type === "reward" && rewardSkip > 0) {
      rewardSkip--;
      continue;
    }

    const rawMinutes = step.minutes ?? (step.type === "study" ? 30 : 10);
    if (step.type === "study") {
      segments.push({ type: "study", minutes: rawMinutes });
      continue;
    }

    segments.push({ type: step.type, minutes: rawMinutes });
  }

  return segments;
}

/** プラン目標から全体スケジュールを組み、ログで消化済みを除いた残りを返す */
export function remainingFromTargetSchedule(plan: DailyPlan): PlannedSegment[] {
  const includePreStudyAtStart = false;
  const remStudy =
    plan.targetStudyMinutes - (plan.studyDoneMinutes ?? 0);
  const remReward =
    plan.targetRewardMinutes - (plan.rewardDoneMinutes ?? 0);

  if (shouldApplyOpenEndedStudyRamp(plan)) {
    return buildOpenEndedRampProjectedSchedule(
      plan,
      remStudy,
      remReward,
      countCompletedStudyBlocks(plan)
    );
  }

  const rhythm =
    plan.rhythm ??
    optimizeRhythmForBudget(
      normalizeMode(plan.mode),
      plan.targetStudyMinutes,
      plan.targetRewardMinutes
    );

  const full = buildProjectedSchedule(
    plan.targetStudyMinutes,
    plan.targetRewardMinutes,
    rhythm.studyMinutes,
    getPlanScheduleMode(plan),
    includePreStudyAtStart
  );

  let studySkip = (plan.log ?? []).filter((entry) => entry.type === "study").length;
  let rewardSkip = (plan.log ?? []).filter((entry) => entry.type === "reward").length;

  const remaining: PlannedSegment[] = [];
  for (const segment of full) {
    if (segment.type === "study" && studySkip > 0) {
      studySkip--;
      continue;
    }
    if (segment.type === "reward" && rewardSkip > 0) {
      rewardSkip--;
      continue;
    }
    remaining.push(segment);
  }

  return applyOpenEndedStudyRampToSegments(
    plan,
    remaining,
    countCompletedStudyBlocks(plan)
  );
}

function prependPendingHeadRewards(
  plan: DailyPlan,
  segments: PlannedSegment[]
): PlannedSegment[] {
  const prefix: PlannedSegment[] = [];

  if (shouldIncludeTensionBonus(plan)) {
    const minutes =
      (plan.tensionBonusMinutes ?? 0) - (plan.tensionBonusDoneMinutes ?? 0);
    if (minutes > 0) {
      prefix.push({ type: "reward", minutes });
    }
  }

  if (shouldIncludePreStudyReward(plan)) {
    prefix.push({ type: "reward", minutes: LIGHT_MODE_PRE_STUDY_REWARD });
  }

  if (prefix.length === 0) return segments;

  const headMinutes = prefix.reduce((sum, segment) => sum + segment.minutes, 0);
  let consumedHead = 0;
  for (const segment of segments) {
    if (segment.type !== "reward") break;
    consumedHead += segment.minutes;
  }
  if (consumedHead >= headMinutes) return segments;

  return [...prefix, ...applyRoadmapDisplayFilters(segments)];
}

/** セッション用の残りスケジュール（ロードマップ優先） */
export function remainingScheduleSegments(plan: DailyPlan): PlannedSegment[] {
  const base = plan.roadmapSteps?.length
    ? remainingScheduleFromRoadmap(plan)
    : remainingFromTargetSchedule(plan);

  const withHead = plan.roadmapSteps?.length
    ? base
    : prependPendingHeadRewards(plan, base);
  const merged = mergeAdjacentRewardSegments(withHead);

  if (
    plan.openEnded &&
    shouldApplyOpenEndedStudyRamp(plan) &&
    !validateAlternatingSchedule(merged, merged.some((s) => s.type === "reward"))
  ) {
    return mergeAdjacentRewardSegments(
      prependPendingHeadRewards(plan, remainingFromTargetSchedule(plan))
    );
  }

  return merged;
}
