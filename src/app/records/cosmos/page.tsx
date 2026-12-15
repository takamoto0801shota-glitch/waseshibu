"use client";

import { CosmosPageContent } from "@/app/cosmos/CosmosPageContent";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppRouter } from "@/hooks/useAppRouter";
import { resolveCosmosMapHref } from "@/lib/cosmos/paths";
import { RECORDS_COSMOS_ENABLED } from "@/lib/cosmos/uiEnabled";
import { useEffect } from "react";
import "@/app/cosmos-planet.css";

/** 記録タブから開く太陽系ボード（ナビは共通の「←戻る」） */
export default function RecordsCosmosMapPage() {
  const router = useAppRouter();
  const { t } = useTranslation();

  useEffect(() => {
    if (!RECORDS_COSMOS_ENABLED) return;
    // 本線 /cosmos があるときは一本化（戻る履歴を汚さない）
    const canonical = resolveCosmosMapHref();
    if (canonical !== "/records/cosmos") {
      router.replace(canonical);
    }
  }, [router]);

  if (!RECORDS_COSMOS_ENABLED) {
    return (
      <div className="page-shell-scroll cosmos-navy-bg">
        <main className="page-shell-scroll__main max-w-md mx-auto w-full px-5 pt-[max(4.75rem,calc(env(safe-area-inset-top)+3.75rem))] pb-6">
          <p className="text-sm text-muted">{t("common.back")}</p>
        </main>
      </div>
    );
  }

  if (resolveCosmosMapHref() !== "/records/cosmos") {
    return null;
  }

  return <CosmosPageContent />;
}
