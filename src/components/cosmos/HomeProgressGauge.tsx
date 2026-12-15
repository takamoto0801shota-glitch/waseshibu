"use client";

import { useMemo, useState, useEffect, type ReactNode } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { PlanetVisual } from "@/components/cosmos/PlanetVisual";
import { useTranslation } from "@/components/LocaleProvider";
import { resolveCosmosMapHref } from "@/lib/cosmos/paths";
import {
  bodyHoursProgressLabel,
  bodyInvestedSeconds,
  bodyProgressRatio,
  isBodyComplete,
  isBodyUnlocked,
  isSunActivated,
  previewCosmosWithLiveSeconds,
  resolveBuildingPlanetId,
  resolveDisplayBodyId,
  resolveHomeBuildStatus,
} from "@/lib/cosmos/progress";
import type { PlanetId } from "@/lib/cosmos/types";
import { resolveStudyingLiveSegmentSeconds } from "@/lib/v4Session";
import { useAppStore } from "@/store/useAppStore";

/** 右カラム（進捗パネル幅）復元後の左スペースに収まるサイズ */
const PLANET_SIZE = 228;
/** 宇宙ページコンパクトカード用 */
const PLANET_SIZE_COMPACT = 188;

export interface HomeProgressGaugeProps {
  hideMapButton?: boolean;
  /** 宇宙ページ用：低背でスクロール不要にする */
  compact?: boolean;
  /** マップで選中の惑星（宇宙ページ）。カード内に操作を出す */
  inspectId?: PlanetId | null;
  onInspectClose?: () => void;
}

/**
 * ホーム／宇宙の進捗カード
 * 左：天体（左上チップと重なってよい） / 右：見出し・状態・時間＋%・ゲージ
 * 宇宙で惑星タップ時は同じ枠内に操作UIを重ねる（サイズ固定）
 */
export function HomeProgressGauge({
  hideMapButton = false,
  compact = false,
  inspectId = null,
  onInspectClose,
}: HomeProgressGaugeProps) {
  const router = useAppRouter();
  const { t } = useTranslation();
  const cosmosBase = useAppStore((s) => s.cosmos);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const activePlanetId = useAppStore((s) => s.cosmos.activePlanetId);
  const selectCosmosPlanet = useAppStore((s) => s.selectCosmosPlanet);
  const rebuildCosmosPlanet = useAppStore((s) => s.rebuildCosmosPlanet);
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

  const buildStatus = resolveHomeBuildStatus(cosmos);
  const focusId = resolveDisplayBodyId(cosmos);
  const displayId = inspectId ?? focusId;
  const name = t(`cosmos.bodies.${displayId}`);
  const hours = bodyHoursProgressLabel(cosmos, displayId);
  const ratio = bodyProgressRatio(cosmos, displayId);
  const percent = Math.round(ratio * 100);
  const statusLabel =
    buildStatus.phase === "complete" && !inspectId
      ? t("cosmos.statusCompleteShort")
      : t("cosmos.statusBuildingShort");

  const inspecting = inspectId != null;
  const inspectingLocked =
    inspecting && !isBodyUnlocked(cosmos, inspectId);
  const inspectingActive =
    inspecting && !inspectingLocked && activePlanetId === inspectId;
  const inspectingComplete =
    inspecting && !inspectingLocked && isBodyComplete(cosmos, inspectId);
  const inspectingInProgress =
    inspecting &&
    !inspectingLocked &&
    !inspectingComplete &&
    bodyInvestedSeconds(cosmos, inspectId) > 0;

  let inspectActions: ReactNode = null;
  if (inspecting && inspectId) {
    if (inspectingLocked) {
      const buildingId = resolveBuildingPlanetId(cosmos);
      const lockedMessage = !isSunActivated(cosmos)
        ? t("cosmos.lockedHint")
        : buildingId
          ? t("cosmos.busyBuildingLockHint", {
              name: t(`cosmos.bodies.${buildingId}`),
            })
          : t("cosmos.stillLocked");
      inspectActions = (
        <div
          className="home-progress-card__action home-progress-card__action--locked"
          role="status"
        >
          {lockedMessage}
        </div>
      );
    } else if (inspectingComplete) {
      inspectActions = (
        <>
          <p className="home-progress-card__status">
            {t("cosmos.completedBody")}
          </p>
          <button
            type="button"
            className="home-progress-card__action v4-btn-tap"
            onClick={() => {
              rebuildCosmosPlanet(inspectId);
            }}
          >
            {t("cosmos.buildAgain")}
          </button>
        </>
      );
    } else if (inspectingInProgress) {
      inspectActions = (
        <>
          {inspectingActive ? (
            <p className="home-progress-card__status">
              {t("cosmos.buildingNow")}
            </p>
          ) : null}
          <div className="home-progress-card__actions">
            <button
              type="button"
              className="home-progress-card__action v4-btn-tap"
              onClick={() => {
                selectCosmosPlanet(inspectId);
              }}
            >
              {t("cosmos.continueBuilding")}
            </button>
            <button
              type="button"
              className="home-progress-card__action home-progress-card__action--secondary v4-btn-tap"
              onClick={() => {
                rebuildCosmosPlanet(inspectId);
              }}
            >
              {t("cosmos.buildFromStart")}
            </button>
          </div>
        </>
      );
    } else if (inspectingActive) {
      inspectActions = (
        <p className="home-progress-card__status">{t("cosmos.buildingNow")}</p>
      );
    } else {
      inspectActions = (
        <button
          type="button"
          className="home-progress-card__action v4-btn-tap"
          onClick={() => {
            selectCosmosPlanet(inspectId);
          }}
        >
          {t("cosmos.buildThis")}
        </button>
      );
    }
  }

  return (
    <section
      className={`home-progress-card${compact ? " home-progress-card--compact" : ""}${
        inspecting ? " home-progress-card--inspect" : ""
      }`}
      aria-label={
        inspecting
          ? t("cosmos.selected", { name })
          : `${name}. ${statusLabel}. ${hours}. ${percent}%`
      }
    >
      <div className="home-progress-card__chip">
        <span className="home-progress-card__chip-icon" aria-hidden>
          ✦
        </span>
        <span>{name}</span>
      </div>

      {inspecting ? (
        <button
          type="button"
          className="home-progress-card__close v4-btn-tap"
          aria-label={t("cosmos.memoClose")}
          onClick={onInspectClose}
        >
          ❌
        </button>
      ) : null}

      <div className="home-progress-card__planet" aria-hidden>
        <PlanetVisual
          id={displayId}
          progress={
            inspectingComplete ? 1 : Math.max(0.02, ratio)
          }
          size={compact ? PLANET_SIZE_COMPACT : PLANET_SIZE}
          dimmed={!!inspectingLocked}
          living={!inspectingLocked}
          interactive={false}
        />
      </div>

      <div className="home-progress-card__aside">
        {inspecting ? (
          <>
            <div className="home-progress-card__heading">
              <p className="home-progress-card__headline">{name}</p>
              <p className="home-progress-card__hours">{hours}</p>
            </div>
            <div className="home-progress-card__inspect">{inspectActions}</div>
          </>
        ) : (
          <>
            <div className="home-progress-card__heading">
              <p className="home-progress-card__headline">{name}</p>
              <p className="home-progress-card__status">{statusLabel}</p>
            </div>

            <div className="home-progress-card__panel">
              <div className="home-progress-card__meta">
                <p className="home-progress-card__hours">{hours}</p>
                <p className="home-progress-card__percent">
                  <strong>{percent}</strong>%
                </p>
              </div>
              <div className="home-progress-card__track">
                <div
                  className="home-progress-card__fill"
                  style={{ width: `${Math.round(ratio * 1000) / 10}%` }}
                />
              </div>
            </div>

            {hideMapButton ? null : (
              <button
                type="button"
                className="home-progress-card__map v4-btn-tap"
                onClick={() => router.push(resolveCosmosMapHref())}
              >
                <svg
                  className="home-progress-card__map-icon"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden
                >
                  <circle cx="12" cy="12" r="2.5" />
                  <ellipse cx="12" cy="12" rx="9" ry="3.5" />
                  <ellipse
                    cx="12"
                    cy="12"
                    rx="3.5"
                    ry="9"
                    transform="rotate(25 12 12)"
                  />
                </svg>
                {t("home.viewMap")}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
