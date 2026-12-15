"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { formatHoursCompact } from "@/lib/cosmos/progress";
import { delightProgressForPlayback } from "@/lib/cosmos/stageReveal";
import { CELESTIAL_DEFS } from "@/lib/cosmos/types";
import type { StudyCompletionReward } from "@/lib/cosmos/studyCompletionReward";

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

interface ClosingProgressGaugeProps {
  reward: StudyCompletionReward;
  /** evolution 開始からアニメを回す */
  active: boolean;
  /** nextTease の 1 秒前に完了する長さ */
  animMs: number;
}

/**
 * クロージング用：勉強開始時点（設定時）→ 終了後の増分を大きく見せるゲージ。
 */
export function ClosingProgressGauge({
  reward,
  active,
  animMs,
}: ClosingProgressGaugeProps) {
  const { t } = useTranslation();
  const before = clamp01(reward.progressBefore);
  const after = clamp01(reward.progressAfter);
  const [ratio, setRatio] = useState(before);
  const [growing, setGrowing] = useState(false);

  useEffect(() => {
    if (!active) {
      setRatio(before);
      setGrowing(false);
      return;
    }

    setRatio(before);
    setGrowing(true);
    let raf = 0;
    let startAt = 0;
    const duration = Math.max(1, animMs);

    const tick = (now: number) => {
      if (startAt === 0) startAt = now;
      const t01 = Math.min(1, (now - startAt) / duration);
      setRatio(delightProgressForPlayback(before, after, t01));
      if (t01 < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setRatio(after);
        setGrowing(false);
      }
    };

    // レイアウト後に開始（before が一瞬見える）
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(tick);
    });

    return () => cancelAnimationFrame(raf);
  }, [active, reward.rewardId, before, after, animMs]);

  const target = CELESTIAL_DEFS[reward.bodyId].targetSeconds;
  const invested = Math.round(ratio * target);
  const hoursLabel = `${formatHoursCompact(invested)} / ${formatHoursCompact(target)}`;
  const bodyName = t(`cosmos.bodies.${reward.bodyId}`);
  const title =
    after >= 1
      ? `${bodyName} ${t("cosmos.completedBody")}`
      : t("cosmos.buildingPlanet", { name: bodyName });

  const beforePct = Math.round(before * 1000) / 10;
  const afterPct = Math.round(ratio * 1000) / 10;
  const gainPct = Math.max(0, afterPct - beforePct);
  const deltaPct = Math.max(0, Math.round((after - before) * 1000) / 10);
  const isGaining = growing && gainPct > 0.15;

  return (
    <div
      className={`closing-gauge${isGaining ? " closing-gauge--growing" : ""}${
        !growing && after > before ? " closing-gauge--settled" : ""
      }`}
      aria-label={`${title}. ${hoursLabel}`}
    >
      <p className="closing-gauge__title">{title}</p>
      <div className="closing-gauge__meta">
        <span className="closing-gauge__hours tabular-nums">{hoursLabel}</span>
        {deltaPct > 0 ? (
          <span className="closing-gauge__delta tabular-nums">
            {t("closing.gaugeDelta", { n: deltaPct })}
          </span>
        ) : null}
      </div>
      <div
        className="closing-gauge__track"
        role="progressbar"
        aria-valuenow={afterPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="closing-gauge__fill closing-gauge__fill--before"
          style={{ width: `${beforePct}%` }}
        />
        <div
          className={`closing-gauge__fill closing-gauge__fill--gain${
            isGaining ? " closing-gauge__fill--gain-live" : ""
          }`}
          style={{
            left: `${beforePct}%`,
            width: `${gainPct}%`,
          }}
        >
          <span className="closing-gauge__shine" aria-hidden />
          <span className="closing-gauge__tip" aria-hidden />
        </div>
        {beforePct > 0.5 && beforePct < 99.5 ? (
          <span
            className="closing-gauge__mark"
            style={{ left: `${beforePct}%` }}
            aria-hidden
          />
        ) : null}
      </div>
    </div>
  );
}
