"use client";

import { useTranslation } from "@/components/LocaleProvider";

/** ホーム上部 — 休憩画面と同じ落ち着いたゴシック */
export function AstrofocusHomeHeader() {
  const { t } = useTranslation();

  return (
    <header className="relative z-[3] shrink-0 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-0 max-w-md mx-auto w-full">
      <div className="min-w-0 pt-0.5">
        <p className="text-[2rem] font-black leading-none tracking-tight text-text">
          AstroFocus
        </p>
        <p className="mt-1.5 text-[0.7rem] font-medium leading-snug tracking-wide text-white/50">
          {t("home.brandTagline")}
        </p>
      </div>
    </header>
  );
}
