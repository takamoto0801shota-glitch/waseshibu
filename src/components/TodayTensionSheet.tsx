"use client";

import { useTranslation } from "@/components/LocaleProvider";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import {
  getTensionBonusDescription,
  STUDY_TENSION_OPTIONS,
  StudyTension,
} from "@/lib/studyTension";

interface TodayTensionSheetProps {
  open: boolean;
  value: StudyTension | null;
  onChange: (value: StudyTension) => void;
  onClose: () => void;
}

export function TodayTensionSheet({
  open,
  value,
  onChange,
  onClose,
}: TodayTensionSheetProps) {
  const { t } = useTranslation();
  const { present, exiting } = useSheetPresence(open);

  if (!present) return null;

  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";

  return (
    <>
      <div
        className={`fixed inset-0 z-[60] bg-black/30 ${backdropAnim}`}
        onClick={exiting ? undefined : onClose}
      />
      <div
        className={`fixed inset-x-0 bottom-0 z-[70] mx-auto flex max-h-[min(88dvh,100%)] w-full max-w-md flex-col rounded-t-2xl bg-card sketch-border ${panelAnim}`}
      >
        <div className="overflow-y-auto px-5 pt-5 pb-3">
          <h2 className="text-lg font-bold mb-1">{t("tension.sheetTitle")}</h2>
          <p className="text-xs text-muted mb-4">
            {t("tension.sheetDesc")}
          </p>

          <div className="flex flex-col gap-2">
            {STUDY_TENSION_OPTIONS.map((option) => {
              const active = value === option.value;
              const bonus = getTensionBonusDescription(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onChange(option.value)}
                  className={`w-full px-4 py-3 text-sm rounded-lg border text-left transition-colors ${
                    active
                      ? "border-primary bg-primary/10 text-primary font-bold"
                      : "border-border bg-bg text-foreground"
                  }`}
                >
                  <span className="block">{t(`tension.${option.value}`)}</span>
                  {bonus && (
                    <span
                      className={`block text-xs mt-0.5 ${
                        active ? "text-primary/80" : "text-muted"
                      }`}
                    >
                      {bonus}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="shrink-0 border-t border-border bg-card px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            disabled={!value}
            className="sketch-btn sketch-btn-primary w-full py-3 disabled:opacity-50"
          >
            {t("common.done")}
          </button>
        </div>
      </div>
    </>
  );
}
