"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AstrofocusSpinner } from "@/components/AstrofocusSpinner";
import { useTranslation } from "@/components/LocaleProvider";
import {
  selectNavigationBusy,
  useNavigationBusyStore,
} from "@/store/useNavigationBusyStore";

const SAFETY_MS = 12_000;

/**
 * URL 遷移中は画面中央にぐるぐるを出す。
 * - useAppRouter の push/replace
 * - 内部リンククリック
 * - 左上ホーム戻るのビジーと同期
 */
export function NavigationBusyHost() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const busy = useNavigationBusyStore(selectNavigationBusy);
  const begin = useNavigationBusyStore((s) => s.begin);
  const clear = useNavigationBusyStore((s) => s.clear);
  const endAll = useNavigationBusyStore((s) => s.endAll);

  // ルート到着でナビ理由を全消し（begin が多重でも固着しない）
  useEffect(() => {
    clear("nav");
  }, [pathname, searchParams, clear]);

  // 内部 <a> クリックでも必ずビジー（メニュー遷移等）
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = (e.target as Element | null)?.closest?.("a[href]");
      if (!el) return;
      const href = el.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
      if (el.hasAttribute("download")) return;
      if (el.getAttribute("target") === "_blank") return;
      try {
        const url = new URL(href, window.location.href);
        if (url.origin !== window.location.origin) return;
        if (
          url.pathname === window.location.pathname &&
          url.search === window.location.search &&
          url.hash === window.location.hash
        ) {
          return;
        }
        begin("nav");
      } catch {
        /* ignore */
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [begin]);

  // 固着防止
  useEffect(() => {
    if (!busy) return;
    const id = window.setTimeout(() => endAll(), SAFETY_MS);
    return () => window.clearTimeout(id);
  }, [busy, endAll]);

  if (!busy) return null;

  return (
    <div
      className="nav-busy-overlay"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={t("common.navigating")}
    >
      <AstrofocusSpinner size="lg" />
      <p className="nav-busy-overlay__label">{t("common.navigating")}</p>
    </div>
  );
}
