"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/components/LocaleProvider";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import { parseRoadmapMinutesInput } from "@/lib/roadmapEdit";

interface RoadmapMinuteEditSheetProps {
  open: boolean;
  stepLabel?: string;
  minutes: number;
  onCommit: (minutes: number) => void;
  onClose: () => void;
}

function minuteInputClass(widthClass: string) {
  return `${widthClass} text-center text-4xl font-bold bg-transparent outline-none border-b-2 leading-none transition-colors text-foreground border-primary`;
}

export function RoadmapMinuteEditSheet({
  open,
  stepLabel = "",
  minutes,
  onCommit,
  onClose,
}: RoadmapMinuteEditSheetProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(String(minutes));
  const [inputError, setInputError] = useState<string | null>(null);
  const [backdropArmed, setBackdropArmed] = useState(false);
  const { present, exiting } = useSheetPresence(open);

  useEffect(() => {
    if (!open) {
      setBackdropArmed(false);
      return;
    }
    setText(String(minutes));
    setInputError(null);
    setBackdropArmed(false);
    const armTimer = window.setTimeout(() => setBackdropArmed(true), 350);

    const focusInput = () => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.select();
    };

    focusInput();
    const raf = requestAnimationFrame(focusInput);
    const timers = [50, 150, 350].map((delay) =>
      window.setTimeout(focusInput, delay)
    );

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((timer) => window.clearTimeout(timer));
      window.clearTimeout(armTimer);
    };
  }, [open, minutes]);

  if (!present) return null;

  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";

  const commit = () => {
    const parsed = parseRoadmapMinutesInput(text);
    if (parsed == null) {
      setInputError(t("plan.minutesRange"));
      return;
    }
    setInputError(null);
    onCommit(parsed);
  };

  const sheet = (
    <>
      <div
        className={`fixed inset-0 z-[60] bg-black/30 ${backdropAnim}`}
        style={backdropArmed && !exiting ? undefined : { pointerEvents: "none" }}
        onClick={backdropArmed && !exiting ? onClose : undefined}
      />
      <div
        className={`fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-md rounded-t-2xl bg-card sketch-border ${panelAnim}`}
      >
        <div className="px-5 pt-5 pb-3">
          <p className="text-xs font-bold text-muted mb-1">{t("common.editTime")}</p>
          {stepLabel ? (
            <p className="text-sm font-bold truncate mb-4">{stepLabel}</p>
          ) : (
            <div className="mb-3" aria-hidden />
          )}

          <div className="flex items-baseline justify-center gap-3">
            <div className="flex items-baseline gap-1.5">
              <input
                ref={inputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commit();
                  }
                }}
                placeholder="0"
                className={minuteInputClass("w-16")}
                aria-label={
                  stepLabel
                    ? t("plan.stepTimeMinutes", { label: stepLabel })
                    : t("plan.timeMinutes")
                }
              />
              <span className="text-lg font-bold text-muted shrink-0 pb-1">
                m
              </span>
            </div>
          </div>
          {inputError && (
            <p className="text-xs text-red-600 text-center mt-2">{inputError}</p>
          )}
        </div>

        <div className="shrink-0 border-t border-border bg-card px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={commit}
            className="sketch-btn sketch-btn-primary w-full py-3"
          >
            {t("common.confirm")}
          </button>
        </div>
      </div>
    </>
  );

  return createPortal(sheet, document.body);
}
