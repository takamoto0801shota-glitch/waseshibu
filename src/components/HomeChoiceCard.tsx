"use client";

import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

interface HomeChoiceCardProps {
  title: string;
  description: string;
  emoji: string;
  variant: "rest" | "study";
  /** ホーム用の薄い縦幅 */
  compact?: boolean;
  onClick: () => void;
}

export function HomeChoiceCard({
  title,
  description,
  emoji,
  variant,
  compact = false,
  onClick,
}: HomeChoiceCardProps) {
  const isStudy = variant === "study";

  return (
    <button
      type="button"
      onClick={() => {
        emitTapFeedback(isStudy ? "study" : "reward");
        onClick();
      }}
      className={`v4-btn-tap v4-home-choice-card v4-home-choice-card--${variant}${
        compact ? " v4-home-choice-card--compact" : ""
      } flex items-center gap-3`}
    >
      <div
        className={`v4-home-choice-icon v4-home-choice-icon--${variant}${
          compact ? " v4-home-choice-icon--compact" : ""
        }`}
      >
        <span aria-hidden>{emoji}</span>
      </div>

      <div className="relative z-[1] min-w-0 flex-1">
        <p
          className={`leading-tight ${
            compact
              ? "text-[1.5rem] font-bold mb-1.5"
              : "text-[1.625rem] font-bold mb-2"
          } ${isStudy ? "v4-timer-gradient" : "v4-timer-gradient-reward"}`}
        >
          {title}
        </p>
        <p
          className={`font-normal text-muted/85 leading-snug pr-1 whitespace-pre-line ${
            compact
              ? "text-[0.8125rem]"
              : "text-sm leading-relaxed pr-2"
          }`}
        >
          {description}
        </p>
      </div>

      <div
        className={`relative z-[1] v4-home-choice-arrow v4-home-choice-arrow--${variant}${
          compact ? " v4-home-choice-arrow--compact" : ""
        }`}
        aria-hidden
      >
        →
      </div>
    </button>
  );
}
