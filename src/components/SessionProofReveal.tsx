"use client";

import { useEffect, useState } from "react";
import { SessionFlowChip } from "@/components/SessionFlowChip";
import { SessionResultCard } from "@/components/SessionResultCard";
import { WeekStreakBar } from "@/components/feedback/WeekStreakBar";
import { useTranslation } from "@/components/LocaleProvider";
import { SESSION_PROOF_RESULT_AT_MS } from "@/lib/sessionProofReveal";
import { useAppStore } from "@/store/useAppStore";

interface SessionProofRevealProps {
  studyMinutes: number;
  onDone: () => void;
}

/**
 * 勉強終了の再確認直後 → 「今回の集中」直前。
 * デイリーストリーク → 今日の記録表を順番に出し、「次へ」で今回の集中へ。
 */
export function SessionProofReveal({
  studyMinutes,
  onDone,
}: SessionProofRevealProps) {
  const { t } = useTranslation();
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const setupLockedAt = useAppStore((s) => s.setupLockedAt);
  const [showResult, setShowResult] = useState(false);

  useEffect(() => {
    const resultTimer = window.setTimeout(() => {
      setShowResult(true);
    }, SESSION_PROOF_RESULT_AT_MS);
    return () => {
      window.clearTimeout(resultTimer);
    };
  }, []);

  return (
    <div
      className="app-screen-shell cosmos-navy-bg session-proof-reveal"
      aria-live="polite"
      aria-busy={!showResult}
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

        <div
          className={`session-proof-reveal__block session-proof-reveal__block--streak${
            showResult ? " session-proof-reveal__block--settle" : ""
          }`}
        >
          <WeekStreakBar
            records={dailyRecords}
            setupLockedAt={setupLockedAt}
            forceTodayDone
            celebrateToday
          />
        </div>

        <div
          className={`session-proof-reveal__block session-proof-reveal__block--result${
            showResult ? " session-proof-reveal__block--in" : ""
          }`}
          aria-hidden={!showResult}
        >
          {showResult ? <SessionResultCard studyMinutes={studyMinutes} /> : null}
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
