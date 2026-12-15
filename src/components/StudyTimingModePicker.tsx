"use client";

import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

interface StudyTimingModePickerProps {
  mode: "elapsed" | null;
  onSelectElapsed: () => void;
}

function ElapsedIcon() {
  return (
    <svg
      className="study-timing-card__icon"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 1.5" />
      <path d="M9 2h6" />
    </svg>
  );
}

/** 勉強セットアップ：経過時間モード（勉強へ進む） */
export function StudyTimingModePicker({
  mode,
  onSelectElapsed,
}: StudyTimingModePickerProps) {
  const { t } = useTranslation();
  const elapsedActive = mode === "elapsed";

  return (
    <div
      className="study-timing-picker study-timing-picker--timer-only"
      role="group"
      aria-label={t("study.timingPickerAria")}
    >
      <button
        type="button"
        onClick={() => {
          emitTapFeedback("light");
          onSelectElapsed();
        }}
        aria-pressed={elapsedActive}
        className={`study-timing-card v4-btn-tap${
          elapsedActive ? " study-timing-card--active" : ""
        }`}
      >
        <span className="study-timing-card__top">
          <ElapsedIcon />
          <span
            className={`study-timing-card__check${
              elapsedActive ? " study-timing-card__check--on" : ""
            }`}
            aria-hidden
          >
            {elapsedActive ? (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 12.5 10 17.5 19 7.5"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : null}
          </span>
        </span>
        <span className="study-timing-card__title">{t("study.timerMode")}</span>
        <span className="study-timing-card__desc">
          {t("study.timerModeDesc")}
        </span>
      </button>
    </div>
  );
}
