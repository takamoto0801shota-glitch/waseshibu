"use client";

import { useEffect } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { LoadingScreen } from "@/components/LoadingScreen";
import { COSMOS_UI_ENABLED } from "@/lib/cosmos/uiEnabled";
import { HOME_PATH } from "@/lib/onboardingGate";
import { CosmosPageContent } from "./CosmosPageContent";
import "@/app/cosmos-planet.css";

export default function CosmosPage() {
  const router = useAppRouter();

  useEffect(() => {
    if (COSMOS_UI_ENABLED) return;
    router.replace(HOME_PATH);
  }, [router]);

  if (!COSMOS_UI_ENABLED) {
    return <LoadingScreen />;
  }

  return <CosmosPageContent />;
}
