"use client";

import { AstrofocusSpinner } from "@/components/AstrofocusSpinner";
import { useTranslation } from "@/components/LocaleProvider";

/** 認証・ハイドレート待ちの共通ローディング */
export function LoadingScreen({
  message,
}: {
  message?: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="app-screen-shell app-screen-shell--center cosmos-navy-bg gap-3 px-6"
      role="status"
      aria-busy="true"
      aria-label={message ?? t("common.loading")}
      /* ③ 中央寄せの空きも紺。透明抜けで黒帯に見えないようにする */
      style={{ backgroundColor: "var(--app-canvas, #0a1424)" }}
    >
      <AstrofocusSpinner size="lg" />
      <p className="text-sm text-muted">{message ?? t("common.loading")}</p>
    </div>
  );
}
