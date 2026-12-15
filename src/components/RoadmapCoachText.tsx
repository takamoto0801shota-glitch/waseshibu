import {
  buildRoadmapCoachMessage,
  getRoadmapCoachTiming,
} from "@/lib/tensionCoachMessage";
import { StudyTension } from "@/lib/studyTension";
import { DailyPlan, RoadmapStep, ScheduleBlock, UserProfile } from "@/lib/types";

interface RoadmapCoachTextProps {
  plan: DailyPlan;
  steps: RoadmapStep[];
  todayStudyTension?: StudyTension | null;
  profile?: UserProfile | null;
  todaySubjectIds?: string[];
  currentBlock?: ScheduleBlock | null;
  remainingSeconds?: number;
}

export function RoadmapCoachText({
  plan,
  steps,
  todayStudyTension = null,
  profile = null,
  todaySubjectIds = [],
  currentBlock = null,
  remainingSeconds = 0,
}: RoadmapCoachTextProps) {
  const { studyMinutes, rewardMinutes, minutesUntilBreak } =
    getRoadmapCoachTiming(
      plan,
      currentBlock,
      remainingSeconds,
      profile,
      todaySubjectIds,
      todayStudyTension,
      steps
    );
  const lines = buildRoadmapCoachMessage(
    todayStudyTension,
    studyMinutes,
    rewardMinutes,
    minutesUntilBreak
  );
  const breakLineIndex = lines.length - 1;

  return (
    <div className="space-y-0.5">
      {lines.map((line, index) => (
        <p
          key={`${index}-${line}`}
          className={index === breakLineIndex ? "font-bold text-reward" : ""}
        >
          {line}
        </p>
      ))}
    </div>
  );
}
