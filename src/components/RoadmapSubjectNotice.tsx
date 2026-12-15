"use client";

import { buildRoadmapSubjectNotice } from "@/lib/roadmapSubjectNotice";
import { DailyPlan, RoadmapStep, UserProfile } from "@/lib/types";

interface RoadmapSubjectNoticeProps {
  profile: UserProfile;
  plan: DailyPlan;
  steps: RoadmapStep[];
  todaySubjectIds: string[];
}

export function RoadmapSubjectNotice({
  profile,
  plan,
  steps,
  todaySubjectIds,
}: RoadmapSubjectNoticeProps) {
  const notice = buildRoadmapSubjectNotice(
    profile,
    plan,
    steps,
    todaySubjectIds
  );

  if (!notice) return null;

  return (
    <p className="text-muted leading-relaxed pt-1 mt-1 border-t border-border">
      {notice.message}
    </p>
  );
}
