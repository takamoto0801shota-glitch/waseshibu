"use client";

import { useEffect, useRef, useState } from "react";
import { getI18nLocale, translate } from "@/lib/i18n";
import { LOCALE_STORAGE_KEY, type Locale } from "@/lib/i18n/types";

function readStoredLocale(): Locale {
  if (typeof window === "undefined") return "ja";
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    return stored === "en" ? "en" : "ja";
  } catch {
    return "ja";
  }
}

function isStaleAssetError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String(error ?? "");
  const m = message.toLowerCase();
  return (
    m.includes("loading chunk") ||
    m.includes("chunkloaderror") ||
    m.includes("failed to fetch dynamically imported module") ||
    m.includes("importing a module script failed") ||
    m.includes("unexpected token")
  );
}

function hardReload(): void {
  try {
    const stageKey = "af_boot_reload_stage_v2";
    const flagKey = "af_boot_reload_v2";
    let stage = 0;
    try {
      stage = Number(sessionStorage.getItem(stageKey) || "0") || 0;
    } catch {
      stage = 0;
    }
    if (stage >= 2) {
      window.location.href = "/home";
      return;
    }
    try {
      sessionStorage.setItem(stageKey, String(stage + 1));
      sessionStorage.setItem(flagKey, "1");
    } catch {
      /* ignore */
    }
    const u = new URL(window.location.href);
    u.searchParams.set("_afbust", `${Date.now()}-${stage}`);
    u.searchParams.set("_afwhy", "global-error");
    window.location.replace(u.toString());
  } catch {
    window.location.reload();
  }
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [locale, setLocale] = useState<Locale>("ja");
  const tried = useRef(false);

  useEffect(() => {
    console.error("[AstroFocus] global error", error);
    const stored = readStoredLocale();
    setLocale(stored);
    document.documentElement.lang = stored;

    if (tried.current) return;
    if (!isStaleAssetError(error)) return;
    tried.current = true;
    hardReload();
  }, [error]);

  const t = (key: string) => translate(key, undefined, locale || getI18nLocale());

  const onRetry = () => {
    if (isStaleAssetError(error)) {
      hardReload();
      return;
    }
    reset();
  };

  return (
    <html lang={locale}>
      <body
        style={{
          margin: 0,
          position: "fixed",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#0b1220",
          color: "#f5f7fb",
          padding: "1.5rem",
        }}
      >
        <div
          style={{
            maxWidth: "22rem",
            width: "100%",
            textAlign: "center",
            background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "16px",
            padding: "2rem 1.5rem",
          }}
        >
          <h1 style={{ fontSize: "1.125rem", marginBottom: "0.75rem" }}>
            {t("common.loadFailed")}
          </h1>
          <p
            style={{
              fontSize: "0.875rem",
              color: "rgba(245,247,251,0.7)",
              lineHeight: 1.6,
              marginBottom: "1.5rem",
              whiteSpace: "pre-line",
            }}
          >
            {t("common.recordsSavedOnDevice")}
            {"\n"}
            {t("common.reloadAndTry")}
          </p>
          <button
            type="button"
            onClick={onRetry}
            style={{
              width: "100%",
              padding: "0.875rem",
              marginBottom: "0.75rem",
              fontSize: "0.875rem",
              fontWeight: 700,
              cursor: "pointer",
              border: "none",
              borderRadius: "999px",
              background: "linear-gradient(135deg,#5b8cff,#7c5cff)",
              color: "#fff",
            }}
          >
            {t("common.tryAgain")}
          </button>
          <a
            href="/home"
            style={{
              display: "block",
              width: "100%",
              padding: "0.875rem",
              fontSize: "0.875rem",
              fontWeight: 600,
              textDecoration: "none",
              color: "rgba(245,247,251,0.85)",
              border: "1px solid rgba(255,255,255,0.15)",
              borderRadius: "999px",
              boxSizing: "border-box",
            }}
          >
            {t("common.backToHome")}
          </a>
        </div>
      </body>
    </html>
  );
}
