"use client";

import { useState } from "react";
import { HomeMemoScreen } from "@/components/HomeMemoScreen";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

/** ホーム：予約カードとは別のメモ入口 */
export function HomeMemoEntry() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="home-memo-entry v4-btn-tap"
        aria-label={t("studyPickup.memoOpenAria")}
        onClick={() => {
          emitTapFeedback("light");
          setOpen(true);
        }}
      >
        <span className="home-memo-entry__icon" aria-hidden>
          📝
        </span>
        <span className="home-memo-entry__label">{t("studyPickup.memoButton")}</span>
      </button>
      <HomeMemoScreen open={open} onClose={() => setOpen(false)} />
    </>
  );
}