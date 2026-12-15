"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { formatTime } from "@/lib/timeFormat";
import { getI18nLocale, translate } from "@/lib/i18n";
import { translateSubject } from "@/lib/i18n/catalog";
import type { Locale } from "@/lib/i18n/types";

interface FreeTimeTimerLayoutProps {
  label: string;
  remainingSeconds: number;
  totalSeconds?: number;
  isRunning?: boolean;
  headNote?: ReactNode;
  guideText?: ReactNode;
  subtext?: ReactNode;
  footer?: ReactNode;
  topActions?: ReactNode;
  timerEditable?: boolean;
  onTimerEdit?: () => void;
  showRitualEntrance?: boolean;
}

function PencilEditIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

/** フリータイム共通タイマー */
export function FreeTimeTimerLayout({
  label,
  remainingSeconds,
  totalSeconds,
  isRunning = false,
  headNote,
  guideText,
  subtext,
  footer,
  topActions,
  timerEditable = false,
  onTimerEdit,
  showRitualEntrance = false,
}: FreeTimeTimerLayoutProps) {
  const { t } = useTranslation();
  const [ritualActive, setRitualActive] = useState(false);
  const [topSpacer, setTopSpacer] = useState(0);
  const ritualPlayed = useRef(false);
  const areaRef = useRef<HTMLDivElement>(null);
  const blockRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<HTMLDivElement>(null);

  const total = totalSeconds ?? remainingSeconds;
  const gaugePercent =
    total > 0 ? Math.min(100, (remainingSeconds / total) * 100) : 100;
  const isLastMinute = isRunning && remainingSeconds > 0 && remainingSeconds <= 60;
  const isLastTen = isRunning && remainingSeconds > 0 && remainingSeconds <= 10;

  useEffect(() => {
    if (!showRitualEntrance || ritualPlayed.current) return;
    ritualPlayed.current = true;
    setRitualActive(true);
    const id = window.setTimeout(() => setRitualActive(false), 500);
    return () => window.clearTimeout(id);
  }, [showRitualEntrance]);

  useLayoutEffect(() => {
    const area = areaRef.current;
    const block = blockRef.current;
    const timer = timerRef.current;
    if (!area || !block || !timer) return;

    const update = () => {
      const areaHeight = area.clientHeight;
      const blockHeight = block.offsetHeight;
      const timerRect = timer.getBoundingClientRect();
      const blockRect = block.getBoundingClientRect();
      const timerCenterFromBlockTop =
        timerRect.top - blockRect.top + timerRect.height / 2;

      // フッター分だけわずかに上寄せ（光学的な中央）
      const next = Math.round(areaHeight / 2 - timerCenterFromBlockTop - 28);
      const clamped = Math.max(0, Math.min(next, areaHeight - blockHeight));
      setTopSpacer((prev) => (prev === clamped ? prev : clamped));
    };

    update();

    const observer = new ResizeObserver(update);
    observer.observe(area);
    observer.observe(block);

    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [
    label,
    headNote,
    guideText,
    subtext,
    isLastMinute,
    isLastTen,
    ritualActive,
    timerEditable,
    footer,
    remainingSeconds,
  ]);

  return (
    <div className="app-screen-shell cosmos-navy-bg">
      {topActions}

      <div
        ref={areaRef}
        className="flex-1 flex flex-col items-center px-5 max-w-md mx-auto w-full min-h-0 pt-[max(1.25rem,env(safe-area-inset-top))]"
      >
        <div
          className="w-full shrink-0"
          style={{ height: topSpacer }}
          aria-hidden
        />

        <div ref={blockRef} className="w-full shrink-0 text-center">
          {headNote ? (
            <div className="mb-4 w-full v4-hero-card px-4 py-3 text-left text-xs leading-relaxed space-y-0.5">
              {headNote}
            </div>
          ) : null}

          <p className="text-[1.75rem] font-bold tracking-tight mb-2 leading-tight">
            <span className="v4-title-gradient">{label}</span>
          </p>

          {isLastMinute ? (
            <p className="text-base font-bold v4-title-gradient mb-2">
              {t("common.almostThere")}
            </p>
          ) : null}

          <div className={`text-base text-muted leading-relaxed mb-5 ${guideText ? "min-h-[3rem]" : ""}`}>
            {guideText ?? null}
          </div>

          <div
            ref={timerRef}
            className={`v4-hero-card v4-hero-card--pulse px-5 py-7 mb-5 ${
              isLastMinute ? "v4-hero-card--last-minute" : ""
            } ${isLastTen ? "v4-hero-card--last-ten" : ""} ${
              ritualActive ? "v4-timer-scale-in" : ""
            }`}
          >
            <p className="text-[0.65rem] font-bold text-muted tracking-[0.14em] mb-3">
              FREE TIME
            </p>
            <div className="min-h-[5rem] flex items-center justify-center">
              {timerEditable && onTimerEdit ? (
                <div className="relative inline-block">
                  <button
                    type="button"
                    onClick={onTimerEdit}
                    className="text-7xl font-bold tabular-nums v4-timer-gradient-reward w-full text-center px-2 py-1 transition-all"
                    aria-label={t("common.editTimeAria")}
                  >
                    {formatTime(remainingSeconds)}
                  </button>
                  <button
                    type="button"
                    onClick={onTimerEdit}
                    aria-label={t("common.editTimeAria")}
                    className="absolute -top-1 -right-3 flex h-9 w-9 items-center justify-center rounded-full border-2 border-reward/40 bg-card text-reward shadow-md"
                  >
                    <PencilEditIcon />
                  </button>
                </div>
              ) : (
                <p className="text-7xl font-bold tabular-nums v4-timer-gradient-reward w-full text-center transition-all">
                  {formatTime(remainingSeconds)}
                </p>
              )}
            </div>
            {timerEditable ? (
              <p className="text-xs text-muted mt-2">{t("common.tapToChange")}</p>
            ) : null}

            {isRunning && total > 0 ? (
              <div className="v4-free-time-gauge">
                <div
                  className="v4-free-time-gauge-fill"
                  style={{ width: `${gaugePercent}%` }}
                />
              </div>
            ) : null}
          </div>

          {subtext ? (
            <div className="w-full mb-4 flex flex-col gap-3">{subtext}</div>
          ) : null}
        </div>

        <div className="flex-1 w-full min-h-0" aria-hidden />
      </div>

      {footer ? (
        <div className="app-screen-footer">{footer}</div>
      ) : null}
    </div>
  );
}

function FreeTimeSubtext({
  line1,
  line2,
}: {
  line1: string;
  line2?: string;
}) {
  return (
    <>
      {line1}
      {line2 ? (
        <>
          <br />
          {line2}
        </>
      ) : null}
    </>
  );
}

export function buildFreeTimeSubtext(
  nextSubject: string | null,
  subjectsDeferred = false,
  locale?: Locale
): ReactNode {
  const loc = locale ?? getI18nLocale();
  if (subjectsDeferred) {
    return (
      <FreeTimeSubtext
        line1={translate("freeTime.nextChooseSubjects", undefined, loc)}
        line2={translate("freeTime.nextChooseSubjects2", undefined, loc)}
      />
    );
  }
  if (!nextSubject) return null;
  return (
    <FreeTimeSubtext
      line1={translate(
        "freeTime.nextSubject",
        { subject: translateSubject(nextSubject, loc) },
        loc
      )}
      line2={translate("freeTime.nextSubject2", undefined, loc)}
    />
  );
}
