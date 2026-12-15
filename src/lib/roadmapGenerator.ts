import {
  getRemainingRewardMinutes,
  getRemainingStudyMinutes,
  isPlanComplete,
  normalizeDailyPlan,
} from "./planGenerator";
import { isTensionBonusBlockId, TENSION_BONUS_STEP_ID, getPlanScheduleMode } from "./studyTension";
import {
  buildProjectedSchedule,
  MERGED_REWARD_STEP_ID,
  mergeAdjacentRewardSteps,
  sanitizeRoadmapSteps,
  shouldIncludeTensionBonus,
} from "./roadmapPlanner";
import { getI18nLocale, translate } from "./i18n";
import {
  applyOpenEndedStudyRampToSegments,
  buildOpenEndedRampProjectedSchedule,
  nextOpenEndedRampStudyBlockIndex,
  OPEN_ENDED_CYCLE_NOTICE_ID,
  shouldApplyOpenEndedStudyRamp,
} from "./openEndedPlan";
import {
  hasStrengthVariance,
  pickStudySubjectForBlock,
} from "./studySubjectAssign";
import {
  undecidedStudyLabel,
} from "./todaySubjects";
import { translateSubject } from "./i18n/catalog";
import {
  DailyPlan,
  RoadmapStep,
  ScheduleBlock,
  UserProfile,
} from "./types";

function studyLabel(subjectName: string, minutes: number): string {
  const locale = getI18nLocale();
  const subject = translateSubject(subjectName, locale);
  return translate("roadmap.subjectMinutes", { subject, minutes }, locale);
}

function rewardLabel(minutes: number): string {
  const locale = getI18nLocale();
  if (minutes > 0) {
    return translate("roadmap.freeTimeMinutes", { n: minutes }, locale);
  }
  return translate("roadmap.freeTime", undefined, locale);
}

function simplifyLogLabel(label: string, type: "study" | "reward"): string {
  const locale = getI18nLocale();
  if (type === "reward") {
    const m = label.match(/(\d+)/);
    return m
      ? translate("roadmap.freeTimeMinutes", { n: m[1] }, locale)
      : translate("roadmap.freeTime", undefined, locale);
  }
  return label.replace(/（[^）]+）$/, "").replace(/\s+/g, "");
}

function hasActiveHeadReward(steps: RoadmapStep[], stepId: string): boolean {
  return steps.some((step) => step.id === stepId && step.status !== "done");
}

function buildScheduledUpcomingSteps(
  profile: UserProfile,
  activeIds: string[],
  remStudy: number,
  remReward: number,
  rhythm: DailyPlan["rhythm"],
  mode: DailyPlan["mode"],
  sessionIndex: number,
  markFirstUpcoming: boolean,
  plan: DailyPlan,
  startStudyBlockIndex: number,
  subjectsDeferred: boolean
): RoadmapStep[] {
  const extendForStrength = hasStrengthVariance(profile, activeIds);
  const segments = shouldApplyOpenEndedStudyRamp(plan)
    ? buildOpenEndedRampProjectedSchedule(
        plan,
        remStudy,
        remReward,
        startStudyBlockIndex
      )
    : applyOpenEndedStudyRampToSegments(
        plan,
        buildProjectedSchedule(
          remStudy,
          remReward,
          rhythm.studyMinutes,
          mode,
          false,
          extendForStrength
        ),
        startStudyBlockIndex
      );
  const steps: RoadmapStep[] = [];
  let idx = sessionIndex;
  let first = markFirstUpcoming;
  let studyBlockIndex = 0;
  const studyMinutes = segments
    .filter((segment) => segment.type === "study")
    .map((segment) => segment.minutes);

  for (const seg of segments) {
    if (seg.type === "study") {
      if (subjectsDeferred) {
        studyBlockIndex += 1;
        steps.push({
          id: `proj-study-${idx}-${studyBlockIndex - 1}`,
          type: "study",
          label: undecidedStudyLabel(seg.minutes),
          status: first ? "current" : "upcoming",
          minutes: seg.minutes,
        });
      } else {
        const subject = pickStudySubjectForBlock(
          profile,
          activeIds,
          studyMinutes,
          studyBlockIndex,
          sessionIndex
        );
        studyBlockIndex += 1;
        steps.push({
          id: `proj-study-${idx}-${studyBlockIndex - 1}`,
          type: "study",
          label: studyLabel(subject.name, seg.minutes),
          status: first ? "current" : "upcoming",
          minutes: seg.minutes,
        });
      }
      if (first) first = false;
    } else {
      steps.push({
        id: `proj-reward-${idx}`,
        type: "reward",
        label: rewardLabel(seg.minutes),
        status: first ? "current" : "upcoming",
        minutes: seg.minutes,
      });
      if (first) first = false;
      idx++;
    }
  }

  return steps;
}

export function buildRoadmap(
  profile: UserProfile,
  plan: DailyPlan,
  options: {
    todaySubjectIds: string[];
    currentBlock?: ScheduleBlock | null;
  }
): RoadmapStep[] {
  const normalized = normalizeDailyPlan(plan);
  const steps: RoadmapStep[] = [];
  const activeIds = normalized.todaySubjectIds ?? options.todaySubjectIds;
  const subjectsDeferred =
    !!normalized.subjectsDeferred && activeIds.length === 0;

  for (const entry of normalized.log) {
    steps.push({
      id: entry.id,
      type: entry.type,
      label: simplifyLogLabel(entry.label, entry.type),
      status: "done",
      minutes: entry.durationMinutes,
    });
  }

  let remStudy = getRemainingStudyMinutes(normalized);
  let remReward = getRemainingRewardMinutes(normalized);
  let sessionIndex = normalized.sessionCount;
  const rhythm = normalized.rhythm;

  const { currentBlock } = options;

  let markFirstUpcoming =
    !steps.some((s) => s.status === "current") &&
    steps.every((s) => s.status === "done");

  if (currentBlock) {
    steps.push({
      id: currentBlock.id,
      type: currentBlock.type,
      label: simplifyLogLabel(currentBlock.label, currentBlock.type),
      status: "current",
      minutes: currentBlock.durationMinutes,
    });
    markFirstUpcoming = false;
    if (currentBlock.type === "study") {
      remStudy = Math.max(0, remStudy - currentBlock.durationMinutes);
    } else if (currentBlock.id === MERGED_REWARD_STEP_ID) {
      remReward = Math.max(
        0,
        remReward - (currentBlock.rewardPortionMinutes ?? 0)
      );
      sessionIndex += 1;
    } else if (!isTensionBonusBlockId(currentBlock.id)) {
      remReward = Math.max(0, remReward - currentBlock.durationMinutes);
      sessionIndex += 1;
    }
  }

  if (
    shouldIncludeTensionBonus(normalized) &&
    !hasActiveHeadReward(steps, TENSION_BONUS_STEP_ID)
  ) {
    const bonusMinutes =
      (normalized.tensionBonusMinutes ?? 0) -
      (normalized.tensionBonusDoneMinutes ?? 0);
    if (bonusMinutes > 0) {
      steps.push({
        id: TENSION_BONUS_STEP_ID,
        type: "reward",
        label: rewardLabel(bonusMinutes),
        status: markFirstUpcoming ? "current" : "upcoming",
        minutes: bonusMinutes,
      });
      if (markFirstUpcoming) markFirstUpcoming = false;
    }
  }

  if (remStudy > 0) {
    const prefix = steps.filter(
      (step) =>
        step.status === "done" ||
        step.status === "current" ||
        step.id === TENSION_BONUS_STEP_ID
    );
    const suffix = steps.filter(
      (step) => step.type === "checkpoint" || step.type === "goal"
    );
    const markFirst =
      !prefix.some((step) => step.status === "current") && markFirstUpcoming;
    const upcoming = buildScheduledUpcomingSteps(
      profile,
      activeIds,
      remStudy,
      remReward,
      rhythm,
      getPlanScheduleMode(normalized),
      sessionIndex,
      markFirst,
      normalized,
      nextOpenEndedRampStudyBlockIndex(normalized, currentBlock),
      subjectsDeferred
    );
    steps.length = 0;
    steps.push(...prefix, ...upcoming, ...suffix);
    markFirstUpcoming = false;
  }

  if (!normalized.openEnded && (isPlanComplete(normalized) || remStudy <= 0)) {
    steps.push({
      id: "goal",
      type: "goal",
      label: translate("plan.goalComplete"),
      status: steps.some((s) => s.status === "current")
        ? "upcoming"
        : "current",
    });
  } else if (normalized.openEnded && !normalized.openEndedFinished) {
    steps.push({
      id: OPEN_ENDED_CYCLE_NOTICE_ID,
      type: "checkpoint",
      label: translate("coach.openEndedCycle"),
      status: "upcoming",
    });
  } else {
    steps.push({
      id: "goal",
      type: "goal",
      label: translate("plan.goalComplete"),
      status: "upcoming",
    });
  }

  if (
    !currentBlock &&
    steps.length > 0 &&
    !steps.some((s) => s.status === "current")
  ) {
    const first = steps.find(
      (s) =>
        s.status === "upcoming" &&
        s.type !== "goal" &&
        s.type !== "checkpoint"
    );
    if (first) first.status = "current";
  }

  return sanitizeRoadmapSteps(
    mergeAdjacentRewardSteps(steps),
    normalized.mode
  );
}

export function countStepsUntilGoal(steps: RoadmapStep[]): number {
  return steps.filter(
    (s) => s.status !== "done" && s.type !== "goal"
  ).length;
}

export function getNextRewardHint(steps: RoadmapStep[]): string | null {
  const currentIdx = steps.findIndex((s) => s.status === "current");
  const searchFrom = currentIdx >= 0 ? currentIdx + 1 : 0;
  for (let i = searchFrom; i < steps.length; i++) {
    if (steps[i].type === "reward" && steps[i].status !== "done") {
      return steps[i].label;
    }
  }
  return null;
}
