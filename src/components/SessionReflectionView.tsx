"use client";

import { useState } from "react";
import { SessionFlowChip } from "@/components/SessionFlowChip";
import { SessionResultCard } from "@/components/SessionResultCard";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import {
  SESSION_OUTCOMES,
  type SessionOutcome,
} from "@/lib/sessionReflection";
import { useAppStore } from "@/store/useAppStore";

interface SessionReflectionViewProps {
  studyMinutes: number;
  onDone: () => void;
}

const OUTCOME_KEYS: Record<
  SessionOutcome,
  { label: string; hint: string }
> = {
  done: {
    label: "sessionReflection.outcomeDone",
    hint: "sessionReflection.outcomeDoneHint",
  },
  partial: {
    label: "sessionReflection.outcomePartial",
    hint: "sessionReflection.outcomePartialHint",
  },
  missed: {
    label: "sessionReflection.outcomeMissed",
    hint: "sessionReflection.outcomeMissedHint",
  },
};

/**
 * Slice 1: 終了直後の短い振り返り（できた／途中／できなかった＋任意一言）
 */
export function SessionReflectionView({
  studyMinutes,
  onDone,
}: SessionReflectionViewProps) {
  const { t } = useTranslation();
  const recordSessionReflection = useAppStore((s) => s.recordSessionReflection);
  const skipSessionReflection = useAppStore((s) => s.skipSessionReflection);
  const [outcome, setOutcome] = useState<SessionOutcome | null>(null);
  const [note, setNote] = useState("");

  const finish = (mode: "record" | "skip") => {
    emitTapFeedback(mode === "record" ? "study" : "light");
    if (mode === "record" && outcome) {
      recordSessionReflection({ outcome, note });
    } else {
      skipSessionReflection();
    }
    onDone();
  };

  return (
    <div className="app-screen-shell cosmos-navy-bg session-reflection-page">
      <SessionFlowChip>{t("sessionReflection.chip")}</SessionFlowChip>

      <main className="flex-1 flex flex-col max-w-md mx-auto w-full px-5 min-h-0 overflow-y-auto">
        <header className="session-reflection-hero shrink-0">
          <p className="session-reflection-hero__brand">ASTROFOCUS</p>
          <h1 className="session-reflection-hero__title">
            {t("sessionReflection.title")}
          </h1>
          <p className="session-reflection-hero__sub">
            {t("sessionReflection.subtitle")}
          </p>
          {studyMinutes > 0 ? (
            <p className="session-reflection-hero__mins" aria-live="polite">
              {t("sessionReflection.studyMinutes", { n: studyMinutes })}
            </p>
          ) : null}
        </header>

        <SessionResultCard studyMinutes={studyMinutes} />

        <div
          className="session-reflection-outcomes"
          role="radiogroup"
          aria-label={t("sessionReflection.outcomeGroupAria")}
        >
          {SESSION_OUTCOMES.map((key) => {
            const active = outcome === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  emitTapFeedback("light");
                  setOutcome(key);
                }}
                className={`session-reflection-outcome v4-btn-tap${
                  active ? " session-reflection-outcome--active" : ""
                }`}
              >
                <span className="session-reflection-outcome__label">
                  {t(OUTCOME_KEYS[key].label)}
                </span>
                <span className="session-reflection-outcome__hint">
                  {t(OUTCOME_KEYS[key].hint)}
                </span>
              </button>
            );
          })}
        </div>

        <label className="session-reflection-note shrink-0">
          <span className="session-reflection-note__label">
            {t("sessionReflection.noteLabel")}
          </span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 120))}
            rows={2}
            maxLength={120}
            placeholder={t("sessionReflection.notePlaceholder")}
            className="session-reflection-note__input"
          />
        </label>
      </main>

      <div className="app-screen-footer flex flex-col gap-3">
        <button
          type="button"
          disabled={!outcome}
          onClick={() => finish("record")}
          className={`v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base font-bold${
            !outcome ? " opacity-55" : ""
          }`}
        >
          {t("sessionReflection.saveCta")}
        </button>
        <button
          type="button"
          onClick={() => finish("skip")}
          className="v4-btn-tap w-full py-3.5 text-sm text-muted"
        >
          {t("sessionReflection.skipCta")}
        </button>
      </div>
    </div>
  );
}
