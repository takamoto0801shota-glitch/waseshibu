"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PlanetVisual } from "@/components/cosmos/PlanetVisual";
import { useTranslation } from "@/components/LocaleProvider";
import { SunGradientText } from "@/components/SunGradientText";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useCosmosPlanetSize } from "@/hooks/useCosmosPlanetSize";
import {
  CLOSING_EVOLUTION_COMPLETE_MS,
} from "@/lib/closing/closingMachine";
import { resolveCosmosMapHref } from "@/lib/cosmos/paths";
import { delightProgressForPlayback } from "@/lib/cosmos/stageReveal";
import {
  evolutionStageFromProgress,
  evolutionStageLabelKey,
} from "@/lib/cosmos/evolutionStage";
import type { StudyCompletionReward } from "@/lib/cosmos/studyCompletionReward";
import { CELESTIAL_DEFS } from "@/lib/cosmos/types";

interface EarthStageTransitionProps {
  reward: StudyCompletionReward;
  active: boolean;
  /** ClosingProgressGauge と同じ長さで進捗を同期 */
  animMs: number;
  onComplete: () => void;
}

type MotionPhase = "before" | "motion" | "burst" | "after";

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/**
 * クロージング主役の変化演出（全天体）。
 * ゲージと同じ時間軸で進捗を連続再生し、ステージをグラデーション的に渡る。
 */
export function EarthStageTransition({
  reward,
  active,
  animMs,
  onComplete,
}: EarthStageTransitionProps) {
  const { t } = useTranslation();
  const router = useAppRouter();
  const size = useCosmosPlanetSize();
  const [phase, setPhase] = useState<MotionPhase>("before");
  const before = clamp01(reward.progressBefore);
  const after = clamp01(reward.progressAfter);
  const [liveProgress, setLiveProgress] = useState(before);
  const doneRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const palette = CELESTIAL_DEFS[reward.bodyId].palette;
  const toStage = reward.afterStage;
  const fromStage = reward.beforeStage;
  const stageUp = reward.stageChanged;
  const liveStage = evolutionStageFromProgress(liveProgress);
  const liveStageName = t(evolutionStageLabelKey(liveStage, reward.bodyId));
  const toStageName = t(evolutionStageLabelKey(toStage, reward.bodyId));
  /** 遷移アニメの種類（到達 Stage を主に使う） */
  const animKind = stageUp
    ? (`up-to-${toStage}` as const)
    : reward.changeKind === "micro"
      ? ("micro" as const)
      : reward.changeKind === "gather"
        ? ("gather" as const)
        : ("collide" as const);

  useEffect(() => {
    if (!active) {
      setPhase("before");
      setLiveProgress(before);
      doneRef.current = false;
      return;
    }
    doneRef.current = false;
    setPhase("before");
    setLiveProgress(before);

    const completeMs = stageUp
      ? CLOSING_EVOLUTION_COMPLETE_MS.stageUp
      : CLOSING_EVOLUTION_COMPLETE_MS.same;
    const duration = Math.max(800, animMs);

    let raf = 0;
    let startAt = 0;
    const tick = (now: number) => {
      if (startAt === 0) startAt = now;
      const t01 = Math.min(1, (now - startAt) / duration);
      setLiveProgress(delightProgressForPlayback(before, after, t01));
      if (t01 < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setLiveProgress(after);
      }
    };
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(tick);
    });

    const motionAt = Math.min(320, duration * 0.08);
    const burstAt = Math.min(
      duration * 0.62,
      stageUp ? 2600 : 1800
    );
    const afterAt = Math.min(
      duration * 0.78,
      stageUp ? 3200 : 2400
    );

    const t1 = window.setTimeout(() => setPhase("motion"), motionAt);
    const t2 = window.setTimeout(() => setPhase("burst"), burstAt);
    const t3 = window.setTimeout(() => setPhase("after"), afterAt);
    const t4 = window.setTimeout(() => {
      if (doneRef.current) return;
      doneRef.current = true;
      onCompleteRef.current();
    }, completeMs);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [active, reward.rewardId, stageUp, before, after, animMs]);

  const showEarlyFx =
    (animKind === "micro" ||
      animKind === "gather" ||
      animKind === "collide" ||
      animKind === "up-to-2" ||
      animKind === "up-to-3" ||
      animKind === "up-to-4" ||
      animKind === "up-to-5") &&
    phase !== "after";

  const particleCount =
    animKind === "micro"
      ? 3
      : animKind === "gather" || animKind === "up-to-2"
        ? 6
        : animKind === "collide" || animKind === "up-to-3" || animKind === "up-to-4"
          ? 7
          : 5;

  const badgeLabel =
    phase === "after" || liveStage >= toStage ? toStageName : liveStageName;

  return (
    <div
      className={[
        "closing-evo",
        `closing-evo--${animKind}`,
        phase === "motion" ? "closing-evo--motion" : "",
        phase === "burst" ? "closing-evo--burst" : "",
        phase === "after" ? "closing-evo--after" : "",
        stageUp ? "closing-evo--stage-up" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        {
          width: size,
          height: size,
          ["--evo-core" as string]: palette.core,
          ["--evo-mantle" as string]: palette.mantle,
          ["--evo-crust" as string]: palette.crust,
          ["--evo-ocean" as string]: palette.ocean,
          ["--evo-atmo" as string]: palette.atmosphere,
          ["--evo-hi" as string]: palette.highlight,
          ["--evo-ring" as string]: palette.ring ?? "transparent",
        } as CSSProperties
      }
      data-from-stage={fromStage}
      data-to-stage={toStage}
    >
      {phase === "burst" || phase === "after" ? (
        <span className="closing-evo__shock" aria-hidden />
      ) : null}

      {/* Stage 1–5: 粒子／岩石の集合 */}
      {showEarlyFx ? (
        <div className="closing-evo__rocks" aria-hidden>
          {Array.from({ length: particleCount }, (_, i) => (
            <span
              key={i}
              className={`closing-evo__rock closing-evo__rock--${i % 7}${
                phase === "motion" || phase === "burst"
                  ? " closing-evo__rock--in"
                  : ""
              }`}
              style={{ ["--i" as string]: i }}
            />
          ))}
        </div>
      ) : null}

      {/* 進化アップ: いま通過中／到達のステージ名 */}
      {stageUp && (phase === "burst" || phase === "after" || liveStage > fromStage) ? (
        <span className="closing-evo__stage-badge" aria-hidden>
          <SunGradientText>{badgeLabel}</SunGradientText>
        </span>
      ) : null}

      <div
        className={`closing-evo__planet${
          phase === "burst" ? " closing-evo__planet--pop" : ""
        }${phase === "after" ? " closing-evo__planet--settle" : ""}`}
      >
        <PlanetVisual
          id={reward.bodyId}
          progress={liveProgress}
          size={size}
          active
          living={phase === "after" || phase === "burst" || liveProgress >= after}
          interactive
          onTap={() => router.push(resolveCosmosMapHref())}
          suppressEvolveAnim
          morphStages
        />
      </div>
    </div>
  );
}
