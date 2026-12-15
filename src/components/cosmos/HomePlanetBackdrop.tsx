"use client";

import { useMemo, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { PlanetVisual } from "@/components/cosmos/PlanetVisual";
import { useCosmosPlanetSize } from "@/hooks/useCosmosPlanetSize";
import { resolveCosmosMapHref } from "@/lib/cosmos/paths";
import {
  bodyHoursProgressLabel,
  bodyProgressRatio,
  previewCosmosWithLiveSeconds,
  resolveDisplayBodyId,
} from "@/lib/cosmos/progress";
import { resolveStudyingLiveSegmentSeconds } from "@/lib/v4Session";
import { useAppStore } from "@/store/useAppStore";

interface HomePlanetBackdropProps {
  /** 省略時は太陽系へ。null でタップ遷移なし（タッチエフェクトのみ） */
  onTap?: (() => void) | null;
  /** 省略時は画面共通サイズ */
  size?: number;
}

/** ホーム／勉強スタートで共通の進行中天体（位置は cosmos-planet-band で揃える） */
export function HomePlanetBackdrop({
  onTap,
  size: sizeProp,
}: HomePlanetBackdropProps = {}) {
  const router = useAppRouter();
  const cosmos = useAppStore((s) => s.cosmos);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const [now] = useState(() => Date.now());
  const defaultSize = useCosmosPlanetSize();
  const size = sizeProp ?? defaultSize;

  const liveSeconds = isStudying
    ? resolveStudyingLiveSegmentSeconds({
        studyingStartedAt,
        now,
      })
    : 0;

  const preview = useMemo(
    () => previewCosmosWithLiveSeconds(cosmos, liveSeconds),
    [cosmos, liveSeconds]
  );
  const focusId = resolveDisplayBodyId(preview);
  const progress = bodyProgressRatio(preview, focusId);
  const hoursLabel = bodyHoursProgressLabel(preview, focusId);

  const handleTap =
    onTap === null
      ? undefined
      : (onTap ?? (() => router.push(resolveCosmosMapHref())));

  return (
    <div className="cosmos-home-planet">
      <div
        className={`cosmos-home-planet__hit${
          handleTap ? "" : " cosmos-home-planet__hit--static"
        }`}
      >
        <div
          className="cosmos-home-planet__stage"
          style={{ width: size, height: size }}
        >
          <PlanetVisual
            id={focusId}
            progress={Math.max(0.02, progress)}
            size={size}
            active
            living
            interactive
            onTap={handleTap}
            aria-hidden={false}
          />
          <span className="cosmos-home-planet__hours" aria-hidden>
            {hoursLabel}
          </span>
        </div>
      </div>
    </div>
  );
}
