"use client";

import { useState, type ReactNode } from "react";
import { BreakAfterTasksCard } from "@/components/BreakAfterTasksCard";
import {
  buildFreeTimeSubtext,
  FreeTimeTimerLayout,
} from "@/components/FreeTimeTimerLayout";
import { useForegroundNotificationTimers } from "@/hooks/useForegroundNotificationTimers";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { RoadmapMinuteEditSheet } from "@/components/RoadmapMinuteEditSheet";
import {
  deliverFreeTimeEndAlert,
  deliverFreeTimeFiveMinuteAlert,
  deliverFreeTimeOneMinuteAlert,
  deliverFreeTimeThirtySecondsAlert,
  deliverFreeTimeThreeMinuteAlert,
} from "@/lib/notifications/foregroundAlerts";
import { emitTapFeedback, emitV4Event } from "@/lib/feedback/emitV4Event";
import { shouldUseShortFreeTimeLadder } from "@/lib/notifications/leadWarningTiming";
import { ScheduleBlock } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";

interface RewardTimerViewProps {
  block: ScheduleBlock;
  remainingSeconds: number;
  isPreview: boolean;
  isRunning: boolean;
  nextSubject: string | null;
  subjectsDeferred?: boolean;
  allowSpecialFreeTimeMinuteEdit?: boolean;
  onSpecialFreeTimeMinutesCommit?: (minutes: number) => void;
  topActions?: ReactNode;
  topInsetClass?: string;
  onStart: () => void;
  onFinish: () => void;
}

export function RewardTimerView({
  block,
  remainingSeconds,
  isPreview,
  isRunning,
  nextSubject,
  subjectsDeferred = false,
  allowSpecialFreeTimeMinuteEdit = false,
  onSpecialFreeTimeMinutesCommit,
  topActions,
  onStart,
  onFinish,
}: RewardTimerViewProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [minuteEditOpen, setMinuteEditOpen] = useState(false);
  const [ritualPending, setRitualPending] = useState(false);

  const totalSeconds = block.durationMinutes * 60;
  const timerEndsAt = useAppStore((s) => s.timerEndsAt);
  const freeTimeTimerActive = isRunning && !isPreview && timerEndsAt != null;

  useForegroundNotificationTimers({
    endsAt: freeTimeTimerActive ? timerEndsAt : null,
    enabled: freeTimeTimerActive,
    sessionKey: block.id,
    shortFreeTimeLadder: shouldUseShortFreeTimeLadder(
      block.durationMinutes * 60_000
    ),
    onFiveMinutes: () =>
      deliverFreeTimeFiveMinuteAlert({
        shortFreeTime: shouldUseShortFreeTimeLadder(
          block.durationMinutes * 60_000
        ),
      }),
    onThreeMinutes: deliverFreeTimeThreeMinuteAlert,
    onOneMinute: deliverFreeTimeOneMinuteAlert,
    onThirtySeconds: deliverFreeTimeThirtySecondsAlert,
    onEnd: deliverFreeTimeEndAlert,
  });

  const freeTimeGuide = (
    <span className="whitespace-pre-line">{t("freeTime.guide")}</span>
  );

  const subtext = buildFreeTimeSubtext(nextSubject, subjectsDeferred, locale);
  const subtextBelowTimer = (
    <>
      {subtext ? (
        <p className="text-sm text-muted leading-relaxed px-2 text-center">
          {subtext}
        </p>
      ) : null}
      <div className="w-full text-left">
        <BreakAfterTasksCard />
      </div>
    </>
  );

  const timerEditable =
    isPreview &&
    allowSpecialFreeTimeMinuteEdit &&
    !!onSpecialFreeTimeMinutesCommit;

  const minuteEditSheet = timerEditable ? (
    <RoadmapMinuteEditSheet
      open={minuteEditOpen}
      minutes={block.durationMinutes}
      onClose={() => setMinuteEditOpen(false)}
      onCommit={(minutes) => {
        onSpecialFreeTimeMinutesCommit?.(minutes);
        setMinuteEditOpen(false);
      }}
    />
  ) : null;

  const handleStart = () => {
    emitTapFeedback("reward");
    emitV4Event("free_time_start");
    setRitualPending(true);
    onStart();
  };

  if (isPreview) {
    return (
      <>
        <FreeTimeTimerLayout
          label={t("freeTime.letsHave")}
          guideText={freeTimeGuide}
          remainingSeconds={remainingSeconds}
          totalSeconds={totalSeconds}
          subtext={subtextBelowTimer}
          topActions={topActions}
          timerEditable={timerEditable}
          onTimerEdit={() => setMinuteEditOpen(true)}
          footer={
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={handleStart}
                className="v4-btn-gradient-reward v4-btn-tap v4-btn-tap--reward w-full py-4 text-base"
              >
                {t("freeTime.start")}
              </button>
              <button
                type="button"
                onClick={() => {
                  emitTapFeedback("light");
                  onFinish();
                }}
                className="v4-btn-tap sketch-border w-full py-3.5 text-sm font-semibold text-muted bg-white/10 rounded-full"
              >
                {t("common.skip")}
              </button>
            </div>
          }
        />
        {minuteEditSheet}
      </>
    );
  }

  return (
    <FreeTimeTimerLayout
      label={t("freeTime.active")}
      guideText={freeTimeGuide}
      remainingSeconds={remainingSeconds}
      totalSeconds={totalSeconds}
      isRunning={isRunning}
      subtext={subtextBelowTimer}
      topActions={topActions}
      showRitualEntrance={ritualPending}
      footer={
        <button
          type="button"
          onClick={() => {
            emitTapFeedback("reward");
            onFinish();
          }}
          className="v4-btn-gradient-reward v4-btn-tap v4-btn-tap--reward w-full py-4 text-base"
        >
          {t("freeTime.proceed")}
        </button>
      }
    />
  );
}
