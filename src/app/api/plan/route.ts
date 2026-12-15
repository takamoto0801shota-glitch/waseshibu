import { NextRequest, NextResponse } from "next/server";
import { filterSubjects } from "@/lib/exclusions";
import { createDailyPlan } from "@/lib/planGenerator";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { applyStudyTensionToPlan } from "@/lib/studyTension";
import { splitTotalMinutesByMode } from "@/lib/todayTimeSplit";
import {
  DEFAULT_TOTAL_MINUTES,
  StudyTension,
  UserProfile,
} from "@/lib/types";

interface PlanRequest {
  profile: UserProfile;
  todayTotalMinutes?: number;
  todayStudyTension?: StudyTension | null;
  /** @deprecated */
  todayStudyMinutes?: number;
  /** @deprecated */
  todayRewardMinutes?: number;
  /** @deprecated */
  todayMinutes?: number;
}

function resolveTotalMinutes(body: PlanRequest): number {
  if (body.todayTotalMinutes != null) return body.todayTotalMinutes;
  if (body.todayStudyMinutes != null && body.todayRewardMinutes != null) {
    return body.todayStudyMinutes + body.todayRewardMinutes;
  }
  if (body.todayStudyMinutes != null) {
    return body.todayStudyMinutes + (body.todayRewardMinutes ?? 0);
  }
  if (body.todayMinutes != null && body.todayRewardMinutes != null) {
    return body.todayMinutes + body.todayRewardMinutes;
  }
  return body.todayMinutes ?? DEFAULT_TOTAL_MINUTES;
}

export async function POST(request: NextRequest) {
  if (!(await requireUser())) return unauthorized();
  try {
    const body = (await request.json()) as PlanRequest;
    const profile = {
      ...body.profile,
      subjects: filterSubjects(body.profile.subjects),
    };
    const totalMinutes = resolveTotalMinutes(body);
    const split = splitTotalMinutesByMode(profile.mode, totalMinutes);
    const plan = applyStudyTensionToPlan(
      createDailyPlan(profile, split.studyMinutes, split.rewardMinutes),
      body.todayStudyTension ?? null,
      { resetRoadmap: true }
    );

    return NextResponse.json(plan);
  } catch {
    return NextResponse.json({ error: "生成失敗" }, { status: 500 });
  }
}
