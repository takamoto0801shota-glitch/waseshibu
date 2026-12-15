/** Version4 フィードバックイベント */

export const STUDY_MILESTONE_MINUTES = [5, 15, 30, 60] as const;

export type StudyMilestoneMinutes = (typeof STUDY_MILESTONE_MINUTES)[number];

export type V4EventId =
  | "study_start"
  | "study_milestone"
  | "free_time_enter"
  | "free_time_start"
  | "free_time_last_minute"
  | "free_time_thirty_seconds"
  | "free_time_last_ten"
  | "free_time_complete"
  | "free_time_return"
  | "study_timer_end"
  | "day_complete";

export type CelebrationLevel = "none" | "light" | "medium" | "full";

export interface V4EventPayload {
  milestoneMinutes?: StudyMilestoneMinutes;
  studyMinutes?: number;
  rewardMinutes?: number;
  streakDays?: number;
  freeTimeMinutes?: number;
}

export interface V4EventConfig {
  haptic: "none" | "light" | "success" | "celebration";
  celebration: CelebrationLevel;
  ritualFlash?: boolean;
}

export const V4_EVENT_CONFIG: Record<V4EventId, V4EventConfig> = {
  study_start: {
    haptic: "success",
    celebration: "none",
  },
  study_milestone: {
    haptic: "success",
    celebration: "none",
  },
  free_time_enter: {
    haptic: "celebration",
    celebration: "none",
    ritualFlash: true,
  },
  free_time_start: {
    haptic: "celebration",
    celebration: "none",
    ritualFlash: true,
  },
  free_time_last_minute: {
    haptic: "light",
    celebration: "none",
  },
  free_time_thirty_seconds: {
    haptic: "light",
    celebration: "none",
  },
  free_time_last_ten: {
    haptic: "light",
    celebration: "none",
  },
  free_time_complete: {
    haptic: "success",
    celebration: "light",
  },
  free_time_return: {
    haptic: "light",
    celebration: "none",
  },
  study_timer_end: {
    haptic: "celebration",
    celebration: "light",
    ritualFlash: true,
  },
  day_complete: {
    haptic: "celebration",
    celebration: "full",
    ritualFlash: true,
  },
};
