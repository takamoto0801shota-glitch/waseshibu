"use client";

import { useState } from "react";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import type { Locale } from "@/lib/i18n/types";

interface LocaleToggleButtonProps {
  /** 左上ホームボタンと対になる右上固定表示 */
  fixed?: boolean;
}

const LOCALE_SHORT: Record<Locale, string> = {
  ja: "JA",
  en: "EN",
};

export function LocaleToggleButton({ fixed = false }: LocaleToggleButtonProps) {
  const { locale, setLocale } = useLocale();
  const { t } = useTranslation();
  const [pressed, setPressed] = useState<Locale | null>(null);

  const select = (next: Locale) => {
    if (next === locale) return;
    emitTapFeedback("light");
    setPressed(next);
    setLocale(next);
    window.setTimeout(() => setPressed(null), 180);
  };

  return (
    <div
      role="group"
      aria-label={t("common.language")}
      className={`locale-toggle${fixed ? " locale-toggle--fixed" : ""}`}
    >
      {(["ja", "en"] as const).map((loc) => {
        const active = locale === loc;
        return (
          <button
            key={loc}
            type="button"
            onClick={() => select(loc)}
            aria-pressed={active}
            aria-label={loc === "ja" ? t("common.japanese") : t("common.english")}
            className={`locale-toggle__btn v4-btn-tap${
              active ? " locale-toggle__btn--active" : ""
            }${pressed === loc ? " locale-toggle__btn--pressed" : ""}`}
          >
            {LOCALE_SHORT[loc]}
          </button>
        );
      })}
    </div>
  );
}
