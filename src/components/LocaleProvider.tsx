"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { setI18nLocale, translate } from "@/lib/i18n";
import type { Locale, TranslationParams } from "@/lib/i18n/types";
import { LOCALE_STORAGE_KEY } from "@/lib/i18n/types";

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, params?: TranslationParams) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

const listeners = new Set<() => void>();

function emitLocaleChange(): void {
  for (const listener of listeners) listener();
}

function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function normalizeLocale(value: string | null | undefined): Locale | null {
  return value === "en" || value === "ja" ? value : null;
}

function readStoredLocale(fallback: Locale): Locale {
  if (typeof window === "undefined") return fallback;
  try {
    return normalizeLocale(localStorage.getItem(LOCALE_STORAGE_KEY)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocaleCookie(locale: Locale): void {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_STORAGE_KEY}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
}

function applyLocale(locale: Locale): void {
  setI18nLocale(locale);
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
}

export function LocaleProvider({
  children,
  initialLocale = "ja",
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const serverLocale: Locale = initialLocale === "en" ? "en" : "ja";

  const storedLocale = useSyncExternalStore(
    subscribeLocale,
    () => readStoredLocale(serverLocale),
    () => serverLocale
  );
  // ハイドレーション完了まではサーバーと同じ言語だけを使う。
  const [hydrated, setHydrated] = useState(false);
  const locale = hydrated ? storedLocale : serverLocale;

  const setLocale = useCallback((next: Locale) => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* private mode */
    }
    writeLocaleCookie(next);
    applyLocale(next);
    emitLocaleChange();
  }, []);

  const t = useCallback(
    (key: string, params?: TranslationParams) => translate(key, params, locale),
    [locale]
  );

  const value = useMemo(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t]
  );

  useEffect(() => {
    const stored = readStoredLocale(serverLocale);
    writeLocaleCookie(stored);
    // Suspense 配下の遅いハイドレーションが終わるまで、サーバー言語のままにする。
    const id = window.setTimeout(() => {
      applyLocale(stored);
      setHydrated(true);
      emitLocaleChange();
    }, 50);
    return () => window.clearTimeout(id);
  }, [serverLocale]);

  useEffect(() => {
    applyLocale(locale);
  }, [locale]);

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale must be used within LocaleProvider");
  }
  return ctx;
}

export function useTranslation() {
  return useLocale();
}
