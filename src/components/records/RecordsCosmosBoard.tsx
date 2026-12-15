"use client";

import Link from "next/link";
import { PlanetVisual } from "@/components/cosmos/PlanetVisual";
import { useTranslation } from "@/components/LocaleProvider";
import { SunGradientText } from "@/components/SunGradientText";
import { useAppRouter } from "@/hooks/useAppRouter";
import { resolveCosmosMapHref } from "@/lib/cosmos/paths";
import { RECORDS_COSMOS_ENABLED } from "@/lib/cosmos/uiEnabled";
import {
  evolutionStageFromProgress,
  evolutionStageLabelKey,
} from "@/lib/cosmos/evolutionStage";
import {
  bodyHoursProgressLabel,
  bodyProgressPercent,
  bodyProgressRatio,
  resolveDisplayBodyId,
} from "@/lib/cosmos/progress";
import { minutesToNextEvolutionStage } from "@/lib/cosmos/studyCompletionReward";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

/**
 * 記録タブ／勉強スタート共通の宇宙ボード。
 * 大きさ・形はそのまま（records-cosmos CSS）。
 */
export function RecordsCosmosBoard() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const cosmos = useAppStore((s) => s.cosmos);

  if (!RECORDS_COSMOS_ENABLED) return null;

  const mapHref = resolveCosmosMapHref();
  const bodyId = resolveDisplayBodyId(cosmos);
  const progress = bodyProgressRatio(cosmos, bodyId);
  const stage = evolutionStageFromProgress(progress);
  const stageName = t(evolutionStageLabelKey(stage, bodyId));
  const bodyName = t(`cosmos.bodies.${bodyId}`);
  const percent = bodyProgressPercent(cosmos, bodyId);
  const hoursLabel = bodyHoursProgressLabel(cosmos, bodyId);
  const next = minutesToNextEvolutionStage(bodyId, progress);

  return (
    <section className="records-cosmos" aria-label={t("records.cosmosBoard")}>
      <div className="records-cosmos__head">
        <h2 className="records-cosmos__title">{t("records.cosmosBoard")}</h2>
        <Link href={mapHref} className="records-cosmos__map-link">
          {t("records.openCosmosMap")}
        </Link>
      </div>

      <div className="records-cosmos__card">
        <div className="records-cosmos__planet">
          <PlanetVisual
            id={bodyId}
            progress={progress}
            size={132}
            interactive
            onTap={() => router.push(mapHref)}
          />
        </div>

        <div className="records-cosmos__copy">
          <p className="records-cosmos__eyebrow">{t("records.cosmosGrowing")}</p>
          <p className="records-cosmos__body-name">
            <SunGradientText>{bodyName}</SunGradientText>
          </p>
          <p className="records-cosmos__stage">
            {t("records.cosmosStage", { stage: stageName })}
          </p>
          <p className="records-cosmos__hours">{hoursLabel}</p>

          <div
            className="records-cosmos__bar"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t("records.cosmosProgress", { n: percent })}
          >
            <span
              className="records-cosmos__bar-fill"
              style={{ width: `${percent}%` }}
            />
          </div>

          {next.nextStage != null && next.minutesToNextStage > 0 ? (
            <p className="records-cosmos__next">
              {t("records.cosmosNext", { n: next.minutesToNextStage })}
            </p>
          ) : (
            <p className="records-cosmos__next">
              {t("records.cosmosCompleteBody")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
