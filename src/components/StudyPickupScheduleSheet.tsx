"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import {
  parsePickupTimeFields,
  todayStrLocal,
  tomorrowStrLocal,
  type StudyPickupReservation,
} from "@/lib/studyPickup";

type PickupDayChoice = "today" | "tomorrow";

interface StudyPickupScheduleSheetProps {
  open: boolean;
  onClose: () => void;
  reservation: StudyPickupReservation | null;
  /** すでに予約済みのときだけ置き換え注意を出す */
  isBooked?: boolean;
  /** カード左側で選ばれている日 */
  dayChoice?: PickupDayChoice;
  onCommit: (reservation: StudyPickupReservation) => void;
}

function durationInputClass(widthClass: string) {
  return `${widthClass} text-center text-3xl font-bold bg-transparent outline-none border-b-2 border-primary/50 v4-timer-gradient leading-none`;
}

/** カスタム時間シート（カードの「時間」「カスタム」から開く） */
export function StudyPickupScheduleSheet({
  open,
  onClose,
  reservation,
  isBooked = false,
  dayChoice = "today",
  onCommit,
}: StudyPickupScheduleSheetProps) {
  const { t } = useTranslation();
  const [hourText, setHourText] = useState("19");
  const [minuteText, setMinuteText] = useState("00");
  const [mounted, setMounted] = useState(false);
  const { present, exiting } = useSheetPresence(open);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (reservation) {
      setHourText(String(reservation.hour));
      setMinuteText(String(reservation.minute).padStart(2, "0"));
    } else {
      setHourText("19");
      setMinuteText("00");
    }
  }, [open, reservation]);

  if (!present || !mounted) return null;

  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";

  const commit = () => {
    const { hour, minute } = parsePickupTimeFields(hourText, minuteText);
    const targetDate =
      dayChoice === "tomorrow" ? tomorrowStrLocal() : todayStrLocal();
    emitTapFeedback("study");
    onCommit({ targetDate, hour, minute });
    onClose();
  };

  const sheet = (
    <>
      <div
        className={`fixed inset-0 z-[60] bg-black/30 ${backdropAnim}`}
        onClick={exiting ? undefined : onClose}
      />
      <div
        className={`fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-md rounded-t-3xl bg-card/[0.98] backdrop-blur-md shadow-[0_-8px_40px_rgba(0,180,216,0.15)] border-t-2 border-primary/20 px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] ${panelAnim}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("studyPickup.scheduleTitle")}
      >
        <h2 className="text-lg font-bold mb-1">
          <span className="v4-title-gradient">{t("studyPickup.scheduleTitle")}</span>
        </h2>
        <p className="text-xs text-muted mb-4">{t("studyPickup.customTimeDesc")}</p>

        <div className="v4-hero-card px-4 py-4 mb-4">
          <p className="text-xs font-bold text-muted mb-3 text-center">
            {t("studyPickup.timeLabel")}
          </p>
          <div className="flex items-baseline justify-center gap-3">
            <div className="flex items-baseline gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={hourText}
                onChange={(e) => setHourText(e.target.value)}
                placeholder="19"
                className={durationInputClass("w-14")}
                aria-label={t("studyPickup.hourAria")}
              />
              <span className="text-base font-bold text-muted pb-1">:</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={minuteText}
                onChange={(e) => setMinuteText(e.target.value)}
                placeholder="00"
                className={durationInputClass("w-14")}
                aria-label={t("studyPickup.minuteAria")}
              />
            </div>
          </div>
          {isBooked ? (
            <p className="text-[0.65rem] text-muted/80 text-center mt-3">
              {t("studyPickup.replaceHint")}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={commit}
          className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base"
        >
          {t("studyPickup.setCta")}
        </button>
      </div>
    </>
  );

  return createPortal(sheet, document.body);
}
