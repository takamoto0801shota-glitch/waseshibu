"use client";

import { COSMOS_UI_ENABLED } from "@/lib/cosmos/uiEnabled";
import { CosmosPageContent } from "./CosmosPageContent";
import "@/app/cosmos-planet.css";

export default function CosmosPage() {
  // 一時オフ: 画面は空白。進捗は store / cloud / localStorage archive に残す
  if (!COSMOS_UI_ENABLED) {
    return (
      <div className="page-shell-scroll cosmos-navy-bg cosmos-page">
        <main className="cosmos-page__main flex-1 min-h-0" />
      </div>
    );
  }

  return <CosmosPageContent />;
}
