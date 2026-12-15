import { getDaysUntilTest } from "@/lib/planGenerator";
import {
  computeStreakDays,
  countStudyDaysInLastWeek,
} from "@/lib/streak";
import type { DailyRecord } from "@/lib/types";

export type SessionResultSummary = {
  studyMinutes: number;
  streakDays: number;
  weekStudyDays: number;
  daysUntilTest: number | null;
};

export function buildSessionResultSummary(input: {
  studyMinutes: number;
  dailyRecords: DailyRecord[];
  testDate: string | null | undefined;
}): SessionResultSummary {
  const studyMinutes = Math.max(0, Math.floor(input.studyMinutes || 0));
  const streakDays = computeStreakDays(input.dailyRecords);
  const weekStudyDays = countStudyDaysInLastWeek(input.dailyRecords);
  const daysUntilTest =
    input.testDate != null && input.testDate !== ""
      ? getDaysUntilTest(input.testDate)
      : null;

  return {
    studyMinutes,
    streakDays,
    weekStudyDays,
    daysUntilTest:
      daysUntilTest != null && daysUntilTest >= 0 ? daysUntilTest : null,
  };
}
