"use client";

import { useTranslation } from "@/components/LocaleProvider";
import {
  getLiveRewardMinutes,
  getLiveStudyMinutes,
  normalizeDailyPlan,
} from "@/lib/planGenerator";
import {
  getOpenEndedCumulativeDigestMinutes,
  isOpenEndedPlan,
} from "@/lib/openEndedPlan";
import { DailyPlan, ScheduleBlock } from "@/lib/types";

interface TodayDigestBarProps {
  plan: DailyPlan;
  currentBlock?: ScheduleBlock | null;
  remainingSeconds?: number;
  topClassName?: string;
}

export function TodayDigestBar({
  plan,
  currentBlock = null,
  remainingSeconds = 0,
  topClassName,
}: TodayDigestBarProps) {
  const { t } = useTranslation();
  const topInset =
    topClassName ??
    "pt-[max(4.25rem,calc(env(safe-area-inset-top)+3.25rem))]";
  const targets = normalizeDailyPlan(plan);
  const openEnded = isOpenEndedPlan(plan);

  if (openEnded) {
    const { studyMinutes, rewardMinutes } = getOpenEndedCumulativeDigestMinutes(
      plan,
      currentBlock,
      remainingSeconds
    );

    return (
      <div className={`w-full px-5 ${topInset} pb-3`}>
        <div className="max-w-md mx-auto sketch-border bg-card px-4 py-3">
          <div className="flex justify-between text-sm mb-1">
            <span className="text-muted">{t("common.study")}</span>
            <span className="font-bold tabular-nums">
              {t("common.minUnit", { n: studyMinutes })}
            </span>
          </div>
          <div className="h-2 bg-bg rounded-full overflow-hidden border border-border mb-3">
            <div className="h-full w-full bg-primary rounded-full" />
          </div>
          <div className="flex justify-between text-sm mb-1">
            <span className="text-muted">{t("common.free")}</span>
            <span className="font-bold tabular-nums text-reward">
              {t("common.minUnit", { n: rewardMinutes })}
            </span>
          </div>
          <div className="h-2 bg-bg rounded-full overflow-hidden border border-border">
            <div className="h-full w-full bg-reward rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  const liveStudy = getLiveStudyMinutes(plan, currentBlock, remainingSeconds);
  const liveReward = getLiveRewardMinutes(plan, currentBlock, remainingSeconds);
  const studyPercent = Math.min(
    100,
    targets.targetStudyMinutes > 0
      ? (liveStudy / targets.targetStudyMinutes) * 100
      : 0
  );
  const rewardPercent = Math.min(
    100,
    targets.targetRewardMinutes > 0
      ? (liveReward / targets.targetRewardMinutes) * 100
      : 0
  );

  return (
    <div className={`w-full px-5 ${topInset} pb-3`}>
      <div className="max-w-md mx-auto sketch-border bg-card px-4 py-3">
        <div className="flex justify-between text-sm mb-1">
          <span className="text-muted">{t("common.study")}</span>
          <span className="font-bold tabular-nums">
            {t("digest.studySlash", {
              done: Math.round(liveStudy),
              target: targets.targetStudyMinutes,
            })}
          </span>
        </div>
        <div className="h-2 bg-bg rounded-full overflow-hidden border border-border mb-3">
          <div
            className="h-full bg-primary rounded-full transition-[width] duration-1000 ease-linear"
            style={{ width: `${studyPercent}%` }}
          />
        </div>
        <div className="flex justify-between text-sm mb-1">
          <span className="text-muted">{t("common.free")}</span>
          <span className="font-bold tabular-nums text-reward">
            {t("digest.studySlash", {
              done: Math.round(liveReward),
              target: targets.targetRewardMinutes,
            })}
          </span>
        </div>
        <div className="h-2 bg-bg rounded-full overflow-hidden border border-border">
          <div
            className="h-full bg-reward rounded-full transition-[width] duration-1000 ease-linear"
            style={{ width: `${rewardPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}
