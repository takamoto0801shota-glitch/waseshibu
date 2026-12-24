"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/components/LocaleProvider";
import { TestDatePicker } from "@/components/TestDatePicker";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import { getDaysUntilTest } from "@/lib/planGenerator";
import { formatTestDateLabel } from "@/lib/testDateUtils";
import { isGuestModeActive, saveGuestTestDate } from "@/lib/guestMode";
import { useAppStore } from "@/store/useAppStore";

/**
 * ホーム：予約カード直上のテスト日バー。
 * 未設定でも同じ見た目で出し、タップでホームから設定できる。
 */
export function HomeTestDateBanner() {
  const { t } = useTranslation();
  const testDate = useAppStore((s) => s.profile.testDate);
  const setTestDate = useAppStore((s) => s.setTestDate);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState(testDate ?? "");
  const [mounted, setMounted] = useState(false);
  const { present, exiting } = useSheetPresence(sheetOpen);

  useEffect(() => {
    setMounted(true);
  }, []);

  const daysLeft = mounted ? getDaysUntilTest(testDate ?? "") : null;
  const dateLabel = testDate ? formatTestDateLabel(testDate) : null;
  const hasDate = Boolean(testDate && dateLabel);
  const hasActiveCountdown = mounted && hasDate && daysLeft != null;

  const chipLabel = hasActiveCountdown
    ? daysLeft === 0
      ? t("home.testDateToday")
      : t("home.testDateRemaining", { n: daysLeft! })
    : hasDate
      ? t("home.testDatePast")
      : t("home.testDateTapToSet");

  const openSheet = () => {
    emitTapFeedback("light");
    setDraft(testDate ?? "");
    setSheetOpen(true);
  };

  const closeSheet = () => setSheetOpen(false);

  const saveAndClose = () => {
    setTestDate(draft);
    if (isGuestModeActive()) saveGuestTestDate(draft);
    emitTapFeedback("study");
    setSheetOpen(false);
  };

  const ariaLabel = hasDate
    ? `${t("home.testDateLabel")} ${dateLabel} ${chipLabel}`
    : `${t("home.testDateLabel")} ${t("common.notSet")}. ${t("home.testDateTapToSet")}`;

  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";

  const sheet =
    present && mounted ? (
      <>
        <div
          className={`fixed inset-0 z-[60] bg-black/30 ${backdropAnim}`}
          onClick={exiting ? undefined : closeSheet}
        />
        <div
          className={`fixed inset-x-0 bottom-0 z-[70] mx-auto flex max-h-[min(88dvh,100%)] w-full max-w-md flex-col rounded-t-3xl bg-card/[0.98] backdrop-blur-md shadow-[0_-8px_40px_rgba(0,180,216,0.15)] border-t-2 border-primary/20 ${panelAnim}`}
          role="dialog"
          aria-modal="true"
          aria-label={t("home.testDateSheetTitle")}
        >
          <div className="overflow-y-auto px-5 pt-5 pb-3">
            <h2 className="text-lg font-bold mb-1">
              <span className="v4-title-gradient">
                {t("home.testDateSheetTitle")}
              </span>
            </h2>
            <p className="text-xs text-muted mb-4">
              {t("home.testDateSheetDesc")}
            </p>
            <TestDatePicker compact value={draft} onChange={setDraft} />
          </div>
          <div className="shrink-0 border-t border-border px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={saveAndClose}
              className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base"
            >
              {t("common.done")}
            </button>
          </div>
        </div>
      </>
    ) : null;

  return (
    <>
      <button
        type="button"
        className="home-test-date-banner"
        onClick={openSheet}
        aria-label={ariaLabel}
      >
        <span className="home-test-date-banner__label">
          {t("home.testDateLabel")}
        </span>
        {hasDate ? (
          <>
            <span className="home-test-date-banner__date">{dateLabel}</span>
            <span className="home-test-date-banner__remaining">{chipLabel}</span>
          </>
        ) : (
          <span className="home-test-date-banner__unset">
            {t("common.notSet")}
            <span className="home-test-date-banner__hint">{chipLabel}</span>
          </span>
        )}
      </button>

      {sheet ? createPortal(sheet, document.body) : null}
    </>
  );
}
