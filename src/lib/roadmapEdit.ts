import { StudyMode, RoadmapStep } from "./types";

export {
  alignPlanFromRoadmapSteps,
  sumRoadmapTargets,
  totalMinutesFromPlan,
} from "./scheduleTotals";

export function canEditRoadmapStepMinutes(step: RoadmapStep): boolean {
  if (step.type !== "study" && step.type !== "reward") return false;
  if (step.status === "done") return false;
  return step.status === "upcoming" || step.status === "current";
}

const MAX_ROADMAP_MINUTES = 600;

/** ユーザーがロードマップで入力した分数（自動生成フィルターは適用しない） */
export function clampUserEditedRoadmapMinutes(rawMinutes: number): number {
  const parsed = Math.round(rawMinutes);
  if (Number.isNaN(parsed) || parsed <= 0) return 1;
  return Math.min(parsed, MAX_ROADMAP_MINUTES);
}

export function parseRoadmapMinutesInput(text: string): number | null {
  const trimmed = text.trim().replace(/m$/i, "").replace(/分$/, "");
  const parsed = parseInt(trimmed, 10);
  if (Number.isNaN(parsed) || parsed <= 0) return null;
  return clampUserEditedRoadmapMinutes(parsed);
}

function formatStudyStepLabel(label: string, minutes: number): string {
  if (/\d+分/.test(label)) {
    return label.replace(/\d+分/, `${minutes}分`);
  }
  return `${label}${minutes}分`;
}

function formatRewardStepLabel(minutes: number): string {
  return minutes > 0 ? `フリータイム${minutes}分` : "フリータイム";
}

export function updateRoadmapStepMinutes(
  steps: RoadmapStep[],
  stepId: string,
  rawMinutes: number,
  _mode: StudyMode
): RoadmapStep[] {
  const minutes = clampUserEditedRoadmapMinutes(rawMinutes);

  return steps.map((step) => {
    if (step.id !== stepId) return step;
    if (!canEditRoadmapStepMinutes(step)) return step;

    if (step.type === "study") {
      return {
        ...step,
        minutes,
        label: formatStudyStepLabel(step.label, minutes),
      };
    }

    if (step.type === "reward") {
      return {
        ...step,
        minutes,
        label: formatRewardStepLabel(minutes),
      };
    }

    return step;
  });
}
