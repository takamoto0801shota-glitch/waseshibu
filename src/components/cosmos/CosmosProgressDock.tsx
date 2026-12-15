"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import {
  bodyHoursProgressLabel,
  bodyProgressRatio,
  isSunActivated,
  previewCosmosWithLiveSeconds,
  resolveDisplayBodyId,
  resolveHomeBuildStatus,
} from "@/lib/cosmos/progress";
import { resolveStudyingLiveSegmentSeconds } from "@/lib/v4Session";
import { useAppStore } from "@/store/useAppStore";

/**
 * マップ下部ドックと同じ進捗パネル（パネルサイズ・見た目は共通 CSS）。
 * 勉強中は毎秒ライブ更新し、ゲージ・時間をマップと一致させる。
 * children にオーバーレイ（惑星タップ時）を載せられる。
 */
export function CosmosProgressDock({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation();
  const cosmosBase = useAppStore((s) => s.cosmos);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isStudying || !studyingStartedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isStudying, studyingStartedAt]);

  const liveSeconds = isStudying
    ? resolveStudyingLiveSegmentSeconds({
        studyingStartedAt,
        now,
      })
    : 0;
  const cosmos = useMemo(
    () => previewCosmosWithLiveSeconds(cosmosBase, liveSeconds),
    [cosmosBase, liveSeconds]
  );

  const displayId = resolveDisplayBodyId(cosmos);
  const buildStatus = resolveHomeBuildStatus(cosmos);
  const focusHours = bodyHoursProgressLabel(cosmos, displayId);
  const focusRatio = bodyProgressRatio(cosmos, displayId);
  const needsPlanetPick = isSunActivated(cosmos) && !cosmos.activePlanetId;

  return (
    <div className={`cosmos-map-dock${className ? ` ${className}` : ""}`}>
      <div
        className="cosmos-map-dock__panel"
        aria-hidden={children ? true : undefined}
      >
        <p className="cosmos-map-dock__title">
          {buildStatus.phase === "complete"
            ? `${t(`cosmos.bodies.${displayId}`)} ${t("cosmos.completedBody")}`
            : t("cosmos.buildingPlanet", {
                name: t(`cosmos.bodies.${displayId}`),
              })}
        </p>
        <div className="cosmos-map-dock__meta">
          <span>{focusHours}</span>
        </div>
        <div className="v4-progress-track cosmos-map-dock__gauge bg-white/10">
          <div
            className="v4-progress-fill"
            style={{ width: `${Math.round(focusRatio * 1000) / 10}%` }}
          />
        </div>
        {needsPlanetPick ? (
          <p className="cosmos-map-dock__hint">{t("cosmos.pickPlanetHint")}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
}
