"use client";

import { useTranslation } from "@/components/LocaleProvider";
import { ScheduleBlock } from "@/lib/types";
import { formatTime } from "@/lib/timeFormat";

function displayStudyLabel(label: string): string {
  return label.replace(/\s*[（(][^）)]*[）)]\s*$/, "").trim();
}

interface StudyTimerViewProps {
  block: ScheduleBlock;
  remainingSeconds: number;
  isPreview: boolean;
  startDisabled?: boolean;
  onStart: () => void;
  onSkip: () => void;
}

export function StudyTimerView({
  block,
  remainingSeconds,
  isPreview,
  startDisabled = false,
  onStart,
  onSkip,
}: StudyTimerViewProps) {
  const { t } = useTranslation();
  const label = displayStudyLabel(block.label);

  if (isPreview) {
    return (
      <div className="w-full max-w-sm flex flex-col items-center">
        <h1 className="text-lg font-bold text-center mb-6">{label}</h1>
        <p className="text-4xl font-light tabular-nums text-primary mb-6">
          {formatTime(block.durationMinutes * 60)}
        </p>
        <div className="w-full max-w-xs flex flex-col gap-3">
          <button
            type="button"
            onClick={onStart}
            disabled={startDisabled}
            className="sketch-btn sketch-btn-primary w-full py-4 text-lg disabled:opacity-40"
          >
            {t("common.start")}
          </button>
          {startDisabled ? (
            <p className="text-xs text-muted text-center">
              {t("session.chooseFromSubjects")}
            </p>
          ) : null}
          <button
            type="button"
            onClick={onSkip}
            className="sketch-btn w-full py-3"
          >
            {t("common.skip")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm flex flex-col items-center">
      <div className="w-64 h-64 rounded-full border-[6px] border-primary flex flex-col items-center justify-center mb-5">
        <span className="text-4xl font-bold tabular-nums text-primary">
          {formatTime(remainingSeconds)}
        </span>
      </div>
      <p className="text-base font-semibold mb-8 text-center">{label}</p>
      <button
        type="button"
        onClick={onSkip}
        className="sketch-btn sketch-btn-primary w-full max-w-xs py-4 text-lg"
      >
        {t("common.skip")}
      </button>
    </div>
  );
}
