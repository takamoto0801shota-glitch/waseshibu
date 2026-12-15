"use client";

import { useEffect } from "react";
import { isStandaloneDisplay } from "@/lib/pwaInstall";
import { getClientBuildId } from "@/lib/bootRecovery";

/**
 * ④ 高さ変数は書かない（--af-standalone-height 等は箱を短く固定して妨害していた）。
 * display / build / scale の観測だけ残す。
 */
export function syncViewportAppHeight(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.afDisplay = isStandaloneDisplay() ? "standalone" : "browser";
  root.dataset.afBuild = getClientBuildId();
  const vv = window.visualViewport;
  if (vv && typeof vv.scale === "number") {
    root.dataset.afVvScale = String(Math.round(vv.scale * 1000) / 1000);
  }
  root.style.removeProperty("--af-standalone-height");
  root.style.removeProperty("--app-lock-height");
  root.style.removeProperty("--app-height");
  root.style.removeProperty("--app-paint-height");
}

export function ViewportAppHeight() {
  useEffect(() => {
    const sync = () => syncViewportAppHeight();
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
    };
  }, []);

  return <div className="af-root-underlay" aria-hidden />;
}
