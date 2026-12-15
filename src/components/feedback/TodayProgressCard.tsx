"use client";

import { useTranslation } from "@/components/LocaleProvider";
import { computeStreakDays } from "@/lib/streak";
import { resolveStudyingElapsedSeconds } from "@/lib/v4Session";
import { useAppStore } from "@/store/useAppStore";

interface TodayProgressCardProps {
  /** リアルタイムの勉強秒数（勉強中画面用） */
  liveStudySeconds?: number;
  compact?: boolean;
}

export function TodayProgressCard({
  liveStudySeconds,
  compact = false,
}: TodayProgressCardProps) {
  const { t } = useTranslation();
  const plan = useAppStore((s) => s.plan);
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const studyingElapsedSeconds = useAppStore((s) => s.studyingElapsedSeconds);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);

  const rewardMinutes = plan?.rewardDoneMinutes ?? 0;
  const streakDays = computeStreakDays(dailyRecords);

  const studyMinutes =
    liveStudySeconds !== undefined
      ? Math.floor(liveStudySeconds / 60)
      : studyingStartedAt
        ? Math.floor(
            resolveStudyingElapsedSeconds({
              studyingStartedAt,
              studyingElapsedSeconds,
            }) / 60
          )
        : (plan?.studyDoneMinutes ?? 0);

  if (compact && studyMinutes === 0 && rewardMinutes === 0 && streakDays === 0) {
    return null;
  }

  if (compact) {
    return (
      <div className="v4-progress-summary flex items-center justify-center gap-2 flex-wrap text-xs font-bold">
        {streakDays > 0 ? (
          <span className="v4-chip">
            🔥 {t("common.dayStreak", { n: streakDays })}
          </span>
        ) : null}
        {studyMinutes > 0 ? (
          <span className="text-primary">
            {t("common.studyProgress", { n: studyMinutes })}
          </span>
        ) : null}
        {rewardMinutes > 0 ? (
          <span className="text-reward">
            {t("common.freeProgress", { n: rewardMinutes })}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="v4-hero-card px-4 py-4 w-full">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold text-muted tracking-[0.12em]">
          {t("common.todayProgress")}
        </p>
        {streakDays > 0 ? (
          <span className="v4-chip text-[0.7rem]">
            🔥 {t("common.dayStreak", { n: streakDays })}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2 text-center">
        <div>
          <p className="text-2xl font-bold tabular-nums v4-timer-gradient leading-none">
            {studyMinutes}
          </p>
          <p className="text-[0.65rem] font-semibold text-muted mt-1">{t("common.studyMin")}</p>
        </div>
        <div>
          <p className="text-2xl font-bold tabular-nums v4-timer-gradient-reward leading-none">
            {rewardMinutes}
          </p>
          <p className="text-[0.65rem] font-semibold text-muted mt-1">{t("common.freeMin")}</p>
        </div>
      </div>
    </div>
  );
}
