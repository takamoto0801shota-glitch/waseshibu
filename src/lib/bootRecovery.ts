/**
 * デプロイ直後の ChunkLoadError / バージョン歪み対策。
 * React 内外の両方から使える純粋ヘルパー。
 */

export const BOOT_RELOAD_KEY = "af_boot_reload_v2";
export const BOOT_RELOAD_STAGE_KEY = "af_boot_reload_stage_v2";

/** ビルド時に埋め込まれるデプロイ識別子（クライアント・サーバー共通） */
export function getClientBuildId(): string {
  return (
    process.env.NEXT_PUBLIC_APP_BUILD_ID ||
    process.env.NEXT_PUBLIC_RAILWAY_GIT_COMMIT_SHA ||
    "dev"
  );
}

export function isStaleAssetError(input: unknown): boolean {
  const message = normalizeErrorMessage(input);
  if (!message) return false;
  const m = message.toLowerCase();

  return (
    m.includes("loading chunk") ||
    m.includes("chunkloaderror") ||
    m.includes("loading css chunk") ||
    m.includes("failed to fetch dynamically imported module") ||
    m.includes("error loading dynamically imported module") ||
    m.includes("importing a module script failed") ||
    m.includes("failed to load module script") ||
    m.includes("error loading module script") ||
    // 古い HTML が HTML を JS として読んだとき
    (m.includes("unexpected token") &&
      (m.includes("<") || m.includes("<!"))) ||
    m.includes("mime type") ||
    m.includes("is not a valid javascript") ||
    m.includes("module script failed") ||
    // Next のルート遷移スキュー
    m.includes("failed to fetch rsc") ||
    m.includes("failed to load chunk")
  );
}

export function normalizeErrorMessage(input: unknown): string {
  if (input == null) return "";
  if (typeof input === "string") return input;
  if (input instanceof Error) {
    return `${input.name} ${input.message}`;
  }
  if (typeof input === "object") {
    const o = input as { message?: unknown; name?: unknown; reason?: unknown };
    const parts = [o.name, o.message, o.reason].filter(Boolean);
    if (parts.length) return parts.map(String).join(" ");
  }
  try {
    return String(input);
  } catch {
    return "";
  }
}

function readStage(): number {
  try {
    const raw = sessionStorage.getItem(BOOT_RELOAD_STAGE_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function writeStage(stage: number): void {
  try {
    sessionStorage.setItem(BOOT_RELOAD_STAGE_KEY, String(stage));
    sessionStorage.setItem(BOOT_RELOAD_KEY, "1");
  } catch {
    /* private mode */
  }
}

/** 正常起動後に呼ぶ。次回デプロイに備えてカウンタをリセット */
export function clearBootReloadState(): void {
  try {
    sessionStorage.removeItem(BOOT_RELOAD_KEY);
    sessionStorage.removeItem(BOOT_RELOAD_STAGE_KEY);
  } catch {
    /* ignore */
  }
}

async function purgeServiceWorkerCaches(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  try {
    const { getServiceWorkerUrl } = await import("@/lib/swUrl");
    await navigator.serviceWorker
      .register(getServiceWorkerUrl(), { scope: "/" })
      .catch(() => undefined);
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
  } catch {
    /* ignore */
  }
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      // iOS は名前が予想外でも残ることがあるので全消し
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    /* ignore */
  }
}

/**
 * 段階的ハードリロード。
 * stage0: cache-bust 付き再読込
 * stage1: SW 更新 + 再読込
 * stage2+: 諦めて false（UI に任せる）
 */
export async function attemptBootRecovery(reason: string): Promise<boolean> {
  if (typeof window === "undefined") return false;

  const stage = readStage();
  if (stage >= 2) return false;

  writeStage(stage + 1);

  if (stage >= 1) {
    await purgeServiceWorkerCaches();
  }

  const url = new URL(window.location.href);
  url.searchParams.set("_afbust", `${Date.now()}-${stage}`);
  // 理由はデバッグ用（本番でも無害）
  url.searchParams.set("_afwhy", reason.slice(0, 40));

  window.location.replace(url.toString());
  return true;
}

export function scheduleBootRecovery(reason: string): void {
  void attemptBootRecovery(reason);
}
