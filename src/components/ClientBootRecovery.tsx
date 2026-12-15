"use client";

import { useEffect } from "react";
import {
  attemptBootRecovery,
  clearBootReloadState,
  getClientBuildId,
  isStaleAssetError,
} from "@/lib/bootRecovery";

/**
 * React 起動後の防衛層。
 * より早い層は layout のインラインスクリプト（React 前）。
 */
export function ClientBootRecovery() {
  useEffect(() => {
    let recovering = false;

    const recover = (reason: string) => {
      if (recovering) return;
      recovering = true;
      void attemptBootRecovery(reason).finally(() => {
        recovering = false;
      });
    };

    const onError = (event: ErrorEvent) => {
      if (
        isStaleAssetError(event.message ?? event.error) ||
        isStaleAssetError(event.error)
      ) {
        recover("window-error");
      }
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStaleAssetError(event.reason)) {
        recover("unhandledrejection");
      }
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    const checkVersionSkew = () => {
      const localId = getClientBuildId();
      if (!localId || localId === "dev") return;

      void fetch("/api/health", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      })
        .then(async (res) => {
          // push degraded で 503 でも buildId は読む（古い HTML 張り付き救済）
          const data = (await res.json().catch(() => null)) as {
            buildId?: string;
          } | null;
          if (
            data &&
            typeof data.buildId === "string" &&
            data.buildId &&
            data.buildId !== "dev" &&
            data.buildId !== localId
          ) {
            recover("version-skew");
          }
        })
        .catch(() => {
          /* offline は無視 */
        });
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        checkVersionSkew();
      }
    };

    // ④ SW をビルド ID 付きで更新し、古い制御を手放しやすくする
    if ("serviceWorker" in navigator) {
      void import("@/lib/swUrl")
        .then(({ getServiceWorkerUrl }) =>
          navigator.serviceWorker.register(getServiceWorkerUrl(), {
            scope: "/",
          })
        )
        .then((reg) => reg?.update?.())
        .catch(() => undefined);
    }

    // 起動直後とフォーカス復帰でバージョン確認（即時＋遅延）
    checkVersionSkew();
    const skewTimer = window.setTimeout(checkVersionSkew, 1500);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);

    // 正常起動できたらフラグ解除 + 復旧クエリを掃除
    const clearTimer = window.setTimeout(() => {
      clearBootReloadState();
      try {
        const u = new URL(window.location.href);
        if (u.searchParams.has("_afbust") || u.searchParams.has("_afwhy")) {
          u.searchParams.delete("_afbust");
          u.searchParams.delete("_afwhy");
          window.history.replaceState(null, "", u.pathname + u.search + u.hash);
        }
      } catch {
        /* ignore */
      }
    }, 8000);

    return () => {
      window.clearTimeout(skewTimer);
      window.clearTimeout(clearTimer);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, []);

  return null;
}
