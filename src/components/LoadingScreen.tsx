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
  const label = message ?? t("common.loading");
  return (
    <div
      className="app-screen-shell app-screen-shell--center cosmos-navy-bg gap-3 px-6"
      role="status"
      aria-busy="true"
      aria-label={label}
      /* ③ 中央寄せの空きも紺。透明抜けで黒帯に見えないようにする */
      style={{ backgroundColor: "var(--app-canvas, #0a1424)" }}
      suppressHydrationWarning
    >
      <AstrofocusSpinner size="lg" />
      <p className="text-sm text-muted" suppressHydrationWarning>
        {label}
      </p>
    </div>
  );
}
