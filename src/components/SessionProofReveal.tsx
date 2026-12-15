"use client";

import { SessionFlowChip } from "@/components/SessionFlowChip";
import { SessionResultCard } from "@/components/SessionResultCard";
import { useTranslation } from "@/components/LocaleProvider";

interface SessionProofRevealProps {
  studyMinutes: number;
  onDone: () => void;
}

/**
 * 勉強終了の再確認直後 → 「今回の集中」直前。
 * 「今日の記録」を出し、「次へ」で今回の集中へ。
 */
export function SessionProofReveal({
  studyMinutes,
  onDone,
}: SessionProofRevealProps) {
  const { t } = useTranslation();

  return (
    <div
      className="app-screen-shell cosmos-navy-bg session-proof-reveal"
      aria-live="polite"
      aria-label={t("sessionProofReveal.aria")}
    >
      <SessionFlowChip>{t("sessionProofReveal.chip")}</SessionFlowChip>

      <main className="session-proof-reveal__main flex-1 flex flex-col max-w-md mx-auto w-full px-5 min-h-0 justify-center">
        <header className="session-proof-reveal__hero shrink-0">
          <p className="session-proof-reveal__brand">ASTROFOCUS</p>
          <h1 className="session-proof-reveal__title">
            {t("sessionProofReveal.title")}
          </h1>
        </header>

        <div className="session-proof-reveal__block session-proof-reveal__block--result session-proof-reveal__block--in">
          <SessionResultCard studyMinutes={studyMinutes} />
        </div>
      </main>

      <div className="app-screen-footer session-proof-reveal__footer">
        <button
          type="button"
          onClick={onDone}
          className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study session-proof-reveal__next w-full text-base font-bold"
        >
          {t("sessionProofReveal.next")}
        </button>
      </div>
    </div>
  );
}
