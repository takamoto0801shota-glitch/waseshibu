import { isStudyRewardScheduleFeasible } from "./roadmapPlanner";
import { MODE_STUDY_REWARD_RATIO, StudyMode } from "./types";

const MIN_TOTAL = 35;
const MIN_STUDY = 30;
const MIN_REWARD = 5;

function roundToNiceMinutes(value: number): number {
  return Math.max(0, Math.round(value / 5) * 5);
}

/**
 * Step1〜2: 「今日の時間」をモード比率で勉強・フリータイムに配分。
 * 例: 120分・自習(6:1) → 勉強約103分 + 自由約17分
 */
export function splitTotalMinutesByMode(
  mode: StudyMode,
  totalMinutes: number
): { studyMinutes: number; rewardMinutes: number } {
  const total = Math.max(MIN_TOTAL, roundToNiceMinutes(totalMinutes));
  const ratio = MODE_STUDY_REWARD_RATIO[mode];
  const parts = ratio.study + ratio.reward;

  let studyMinutes = roundToNiceMinutes((total * ratio.study) / parts);
  let rewardMinutes = total - studyMinutes;

  if (studyMinutes < MIN_STUDY) {
    studyMinutes = MIN_STUDY;
    rewardMinutes = Math.max(MIN_REWARD, total - studyMinutes);
  }
  if (rewardMinutes < MIN_REWARD) {
    rewardMinutes = MIN_REWARD;
    studyMinutes = Math.max(MIN_STUDY, total - rewardMinutes);
  }

  if (isStudyRewardScheduleFeasible(studyMinutes, rewardMinutes, mode)) {
    return { studyMinutes, rewardMinutes };
  }

  for (let delta = 5; delta <= 15; delta += 5) {
    const tryStudy = Math.max(MIN_STUDY, studyMinutes - delta);
    const tryReward = total - tryStudy;
    if (
      tryReward >= MIN_REWARD &&
      isStudyRewardScheduleFeasible(tryStudy, tryReward, mode)
    ) {
      return { studyMinutes: tryStudy, rewardMinutes: tryReward };
    }

    const tryRewardUp = Math.min(total - MIN_STUDY, rewardMinutes + delta);
    const tryStudyDown = total - tryRewardUp;
    if (
      tryStudyDown >= MIN_STUDY &&
      isStudyRewardScheduleFeasible(tryStudyDown, tryRewardUp, mode)
    ) {
      return { studyMinutes: tryStudyDown, rewardMinutes: tryRewardUp };
    }
  }

  return { studyMinutes, rewardMinutes };
}
