"use client";

import { useEffect } from "react";
import { CosmosPageContent } from "@/app/cosmos/CosmosPageContent";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAppRouter } from "@/hooks/useAppRouter";
import { resolveCosmosMapHref } from "@/lib/cosmos/paths";
import { RECORDS_COSMOS_ENABLED } from "@/lib/cosmos/uiEnabled";
import { HOME_PATH } from "@/lib/onboardingGate";
import "@/app/cosmos-planet.css";

/** 記録タブから開く太陽系ボード（オフ時はホームへ） */
export default function RecordsCosmosMapPage() {
  const router = useAppRouter();

  useEffect(() => {
    if (!RECORDS_COSMOS_ENABLED) {
      router.replace(HOME_PATH);
      return;
    }
    const canonical = resolveCosmosMapHref();
    if (canonical !== "/records/cosmos") {
      router.replace(canonical);
    }
  }, [router]);

  if (!RECORDS_COSMOS_ENABLED) {
    return <LoadingScreen />;
  }

  if (resolveCosmosMapHref() !== "/records/cosmos") {
    return null;
  }

  return <CosmosPageContent />;
}
