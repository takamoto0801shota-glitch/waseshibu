"use client";

import { useEffect } from "react";
import { AstrofocusSpinner } from "@/components/AstrofocusSpinner";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useTranslation } from "@/components/LocaleProvider";
import { HOME_PATH } from "@/lib/onboardingGate";

/** ルート `/` はホームへ転送 */
export default function RootRedirectPage() {
  const router = useAppRouter();
  const { t } = useTranslation();

  useEffect(() => {
    router.replace(HOME_PATH);
  }, [router]);

  return (
    <div
      className="app-screen-shell app-screen-shell--center cosmos-navy-bg gap-3"
      role="status"
      aria-busy="true"
      aria-label={t("common.navigating")}
    >
      <AstrofocusSpinner size="lg" />
      <p className="text-sm text-muted">{t("common.navigating")}</p>
    </div>
  );
}
