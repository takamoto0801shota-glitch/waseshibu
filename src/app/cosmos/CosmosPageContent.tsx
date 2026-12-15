"use client";

import { useMemo, useState } from "react";
import { CosmosSolarSystem } from "@/components/cosmos/CosmosSolarSystem";
import { HomeProgressGauge } from "@/components/cosmos/HomeProgressGauge";
import { useTranslation } from "@/components/LocaleProvider";
import { resolveHomeBuildStatus } from "@/lib/cosmos/progress";
import type { PlanetId } from "@/lib/cosmos/types";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

/** COSMOS_UI_ENABLED=true のときに使う本体 UI（データは常に store 側に保持） */
export function CosmosPageContent() {
  const { t } = useTranslation();
  const cosmos = useAppStore((s) => s.cosmos);
  const [inspectId, setInspectId] = useState<PlanetId | null>(null);
  const showNextPlanetHint = useMemo(
    () => resolveHomeBuildStatus(cosmos).phase === "complete",
    [cosmos]
  );

  return (
    <div className="page-shell-scroll cosmos-navy-bg cosmos-page">
      <main className="cosmos-page__main flex-1 min-h-0">
        <h1 className="cosmos-page__page-title">{t("cosmos.title")}</h1>

        <section className="cosmos-page__map" aria-label={t("cosmos.mapSection")}>
          <CosmosSolarSystem
            inspectId={inspectId}
            onInspectIdChange={setInspectId}
          />
        </section>

        <div className="cosmos-page__bottom-band">
          {showNextPlanetHint ? (
            <p className="cosmos-page__next-hint whitespace-pre-line">
              {t("cosmos.nextPlanetTapHint")}
            </p>
          ) : null}

          <section
            className="cosmos-page__planet-card"
            aria-label={t("cosmos.planetCard")}
          >
            <HomeProgressGauge
              hideMapButton
              compact
              inspectId={inspectId}
              onInspectClose={() => setInspectId(null)}
            />
          </section>
        </div>
      </main>
    </div>
  );
}
