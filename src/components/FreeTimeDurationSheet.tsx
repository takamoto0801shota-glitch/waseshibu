"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import {
  isBelowMinBreakMinutes,
  parseBreakDurationFields,
} from "@/lib/todayDurationInput";
import { V4_DEFAULT_FREE_TIME_MINUTES } from "@/lib/v4Session";

const DEFAULT_PRESET_MINUTES = [5, 10, 20] as const;
const STUDY_TIMER_PRESET_MINUTES = [15, 30, 60] as const;

interface FreeTimeDurationSheetProps {
  open: boolean;
  onClose: () => void;
  onCommit: (minutes: number) => void;
  title?: string;
  description?: string;
  commitLabel?: string;
  presetMinutes?: readonly number[];
  defaultMinutes?: number;
  variant?: "reward" | "study";
}

function durationInputClass(widthClass: string, variant: "reward" | "study") {
  const accent =
    variant === "study"
      ? "border-primary/50 v4-timer-gradient"
      : "border-reward/50 v4-timer-gradient-reward";
  return `${widthClass} text-center text-3xl font-bold bg-transparent outline-none border-b-2 ${accent} leading-none`;
}

function presetUnitLabel(
  minutes: number,
  t: (key: string) => string
): string {
  return minutes === 60 ? t("common.hour") : t("common.min");
}

function presetDisplayValue(minutes: number): string {
  return minutes === 60 ? "1" : String(minutes);
}

export function FreeTimeDurationSheet({
  open,
  onClose,
  onCommit,
  title,
  description,
  commitLabel,
  presetMinutes = DEFAULT_PRESET_MINUTES,
  defaultMinutes = V4_DEFAULT_FREE_TIME_MINUTES,
  variant = "reward",
}: FreeTimeDurationSheetProps) {
  const { t } = useTranslation();
  const resolvedTitle = title ?? t("freeTime.enterTitle");
  const resolvedDescription =
    description === undefined ? t("freeTime.enterDesc") : description;
  const resolvedCommitLabel = commitLabel ?? t("freeTime.enterStart");

  const [selection, setSelection] = useState<number | null>(null);
  const [hoursText, setHoursText] = useState("0");
  const [minutesText, setMinutesText] = useState(String(defaultMinutes));
  const [mounted, setMounted] = useState(false);
  const [showMinBreakHint, setShowMinBreakHint] = useState(false);
  const { present, exiting } = useSheetPresence(open);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setSelection(null);
    setHoursText("0");
    setMinutesText(String(defaultMinutes));
    setShowMinBreakHint(false);
  }, [open, defaultMinutes]);

  if (!present || !mounted) return null;

  const customMinutes = parseBreakDurationFields(
    hoursText,
    minutesText,
    defaultMinutes
  );
  const selectedMinutes = selection ?? customMinutes;
  const enforceMinBreak = variant === "reward";

  const presetCardClass =
    variant === "study" ? "v4-preset-card v4-preset-card--study" : "v4-preset-card";
  const presetActiveClass =
    variant === "study"
      ? "v4-preset-card-active v4-preset-card-active--study"
      : "v4-preset-card-active";
  const commitButtonClass =
    variant === "study"
      ? "v4-btn-gradient-study v4-btn-tap v4-btn-tap--study"
      : "v4-btn-gradient-reward v4-btn-tap v4-btn-tap--reward";
  const sheetGlow =
    variant === "study"
      ? "shadow-[0_-8px_40px_rgba(0,180,216,0.15)] border-t-2 border-primary/20"
      : "shadow-[0_-8px_40px_rgba(255,140,60,0.15)] border-t-2 border-reward/20";
  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";

  const commit = () => {
    if (selectedMinutes <= 0) return;
    if (enforceMinBreak && isBelowMinBreakMinutes(selectedMinutes)) {
      setShowMinBreakHint(true);
      return;
    }
    setShowMinBreakHint(false);
    emitTapFeedback(variant === "study" ? "study" : "reward");
    onCommit(selectedMinutes);
    onClose();
  };

  const sheet = (
    <>
      <div
        className={`fixed inset-0 z-[60] bg-black/30 ${backdropAnim}`}
        onClick={exiting ? undefined : onClose}
      />
      <div
        className={`fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-md rounded-t-3xl bg-card/[0.98] backdrop-blur-md ${sheetGlow} px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] ${panelAnim}`}
      >
        <h2 className={`text-lg font-bold ${resolvedDescription ? "mb-1" : "mb-4"}`}>
          <span className="v4-title-gradient">{resolvedTitle}</span>
        </h2>
        {resolvedDescription ? (
          <p className="text-xs text-muted mb-4">{resolvedDescription}</p>
        ) : null}

        <div className="grid grid-cols-3 gap-2.5 mb-4">
          {presetMinutes.map((minutes) => {
            const active = selection === minutes;
            return (
              <button
                key={minutes}
                type="button"
                onClick={() => {
                  setSelection(minutes);
                  if (!isBelowMinBreakMinutes(minutes)) {
                    setShowMinBreakHint(false);
                  }
                }}
                aria-pressed={active}
                className={`v4-btn-tap ${presetCardClass} min-h-[4.5rem] ${
                  active ? presetActiveClass : ""
                }`}
              >
                <span
                  className={`text-2xl font-bold ${
                    variant === "study" ? "v4-timer-gradient" : ""
                  }`}
                >
                  {presetDisplayValue(minutes)}
                </span>
                <span className="text-xs font-semibold text-muted mt-1">
                  {presetUnitLabel(minutes, t)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="v4-hero-card px-4 py-4 mb-4">
          <p className="text-xs font-bold text-muted mb-3 text-center">
            {t("common.enterOwnTime")}
          </p>
          <div className="flex items-baseline justify-center gap-3">
            <div className="flex items-baseline gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={hoursText}
                onChange={(e) => {
                  setHoursText(e.target.value);
                  setSelection(null);
                }}
                placeholder="0"
                className={durationInputClass("w-14", variant)}
                aria-label={t("freeTime.hoursAria")}
              />
              <span className="text-base font-bold text-muted pb-1">h</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={minutesText}
                onChange={(e) => {
                  setMinutesText(e.target.value);
                  setSelection(null);
                }}
                placeholder="0"
                className={durationInputClass("w-14", variant)}
                aria-label={t("freeTime.minutesAria")}
              />
              <span className="text-base font-bold text-muted pb-1">m</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={commit}
          disabled={selectedMinutes <= 0}
          className={`${commitButtonClass} w-full py-4 text-base disabled:opacity-50`}
        >
          {resolvedCommitLabel}
        </button>
        {enforceMinBreak && showMinBreakHint ? (
          <p className="mt-2 text-center text-[0.7rem] font-medium leading-snug text-muted/70">
            {t("break.minDurationHint")}
          </p>
        ) : null}
      </div>
    </>
  );

  return createPortal(sheet, document.body);
}

export { STUDY_TIMER_PRESET_MINUTES };
