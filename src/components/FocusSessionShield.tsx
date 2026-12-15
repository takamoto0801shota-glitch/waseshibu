"use client";

import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

interface FocusSessionShieldProps {
  /** Quiet status while focusing (no modal). */
  mode: "chip" | "holdback";
  open?: boolean;
  onStay?: () => void;
  onLeave?: () => void;
}

/**
 * Focus shield: calm focus cue + soft early-leave hold-back.
 * Does not change Push delivery paths.
 */
export function FocusSessionShield({
  mode,
  open = false,
  onStay,
  onLeave,
}: FocusSessionShieldProps) {
  const { t } = useTranslation();

  if (mode === "chip") {
    return (
      <div className="focus-session-shield" aria-live="polite">
        <p className="focus-session-shield__brand">ASTROFOCUS</p>
        <p className="focus-session-shield__status">
          <span className="focus-session-shield__pulse" aria-hidden />
          <span>{t("focusShield.chip")}</span>
        </p>
        <p className="focus-session-shield__hint">
          {t("focusShield.stayHint")}
        </p>
      </div>
    );
  }

  if (!open) return null;

  return (
    <div
      className="focus-session-holdback"
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-holdback-title"
    >
      <div className="focus-session-holdback__veil" aria-hidden />
      <div className="focus-session-holdback__card">
        <p className="focus-session-holdback__brand">ASTROFOCUS</p>
        <h2 id="focus-holdback-title" className="focus-session-holdback__title">
          {t("focusShield.holdbackTitle")}
        </h2>
        <p className="focus-session-holdback__body">
          {t("focusShield.holdbackBody")}
        </p>
        <div className="focus-session-holdback__actions">
          <button
            type="button"
            className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-3.5 text-base font-bold"
            onClick={() => {
              emitTapFeedback("study");
              onStay?.();
            }}
          >
            {t("focusShield.stayCta")}
          </button>
          <button
            type="button"
            className="focus-session-holdback__leave v4-btn-tap w-full py-3 text-sm"
            onClick={() => {
              emitTapFeedback("light");
              onLeave?.();
            }}
          >
            {t("focusShield.leaveCta")}
          </button>
        </div>
      </div>
    </div>
  );
}
