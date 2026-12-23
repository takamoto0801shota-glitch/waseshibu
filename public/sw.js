/* AstroFocus Service Worker — Web Push のみ（ローカルスケジューラ廃止） */
const DB_NAME = "astrofocus-notifications";
const LEGACY_PURGE_CACHE = "astrofocus-sw-meta-v1";
const LEGACY_PURGE_KEY = "legacy-local-schedules-purged-phase0";

/**
 * Phase 0 マイグレーション: 旧 IndexedDB ローカル予約を破棄。
 * Phase 1 以降も、旧 SW から残った DB を消すために維持。
 */
async function purgeLegacyIndexedDb() {
  await new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve(undefined);
    request.onerror = () => resolve(undefined);
    request.onblocked = () => resolve(undefined);
  });
}

/** SW 更新時に1回だけ IndexedDB を全消去 */
async function purgeLegacyLocalSchedulesOnceInSw() {
  try {
    const cache = await caches.open(LEGACY_PURGE_CACHE);
    const hit = await cache.match(LEGACY_PURGE_KEY);
    if (hit) return;
    await purgeLegacyIndexedDb();
    await cache.put(LEGACY_PURGE_KEY, new Response("1"));
  } catch {
    await purgeLegacyIndexedDb();
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await purgeLegacyLocalSchedulesOnceInSw();
      /* ④ 旧プレキャッシュを捨て、HTML/CSS の古い版が残り続けないようにする */
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter(
              (k) =>
                k !== LEGACY_PURGE_CACHE &&
                (k.includes("next") ||
                  k.includes("workbox") ||
                  k.includes("precache") ||
                  k.includes("start-url") ||
                  k.includes("pages"))
            )
            .map((k) => caches.delete(k))
        );
      } catch {
        /* ignore */
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let title = "AstroFocus";
      let body = "";
      let url = "/home";
      let tag = "astrofocus-push";
      let kind = "";
      // payload の指定を尊重（未指定時のみ true）。無条件 true 上書きはしない
      let renotify = true;

      try {
        if (event.data) {
          const payload = event.data.json();
          if (payload && typeof payload === "object") {
            if (typeof payload.title === "string") title = payload.title;
            if (typeof payload.body === "string") body = payload.body;
            if (typeof payload.url === "string") url = payload.url;
            if (typeof payload.tag === "string") tag = payload.tag;
            if (typeof payload.kind === "string") kind = payload.kind;
            if (typeof payload.renotify === "boolean") renotify = payload.renotify;
          }
        }
      } catch {
        try {
          body = event.data ? event.data.text() : "";
        } catch {
          body = "";
        }
      }

      const isSubProbe = tag === "astrofocus-sub-probe";
      // 購読生存確認: サーバーは Push サービス応答で判定済み。
      // iOS は show→close でも空バナーが一瞬出るため、一切表示しない。
      if (isSubProbe) {
        return;
      }

      const isMinimalProbe = tag === "astrofocus-minimal-test";
      if (isMinimalProbe) {
        console.info("[sw][push-minimal] push event received", {
          title,
          tag,
          url,
        });
        await broadcastMinimalProbe({
          type: "ASTROFOCUS_PUSH_MINIMAL",
          stage: "sw_received",
          tag,
          title,
        });
      }

      const icon = new URL("/icon", self.location.origin).href;
      const base = {
        body,
        tag,
        kind,
        data: { url, group: "web-push", kind },
        renotify,
      };
      const shown = await showAstrofocusNotification(title, {
        ...base,
        icon,
        badge: icon,
      });
      let showError = "";
      if (!shown) {
        showError = "showNotification failed after recovery";
        // フォアグラウンド側で購読を張り直せるように通知
        await broadcastToClients({
          type: "ASTROFOCUS_PUSH_SHOW_FAILED",
          tag,
        });
      }

      if (isMinimalProbe) {
        console.info("[sw][push-minimal] notification_shown", {
          ok: shown,
          showError,
        });
        await broadcastMinimalProbe({
          type: "ASTROFOCUS_PUSH_MINIMAL",
          stage: "notification_shown",
          ok: shown,
          error: showError || undefined,
        });
      }
    })()
  );
});

/**
 * 全スロット同等: main/backup/soft/soft_backup に表示優先度なし。
 * 別 kind が届いても既存通知は消さない。同一 kind 再送だけ差し替え。
 * （規則は src/lib/push/swNotificationDisplay.ts と同期）
 */
function resolveNotificationDisplayTag(kind, tag) {
  const k = typeof kind === "string" ? kind.trim() : "";
  if (k.length > 0) return `astrofocus-slot:${k}`;
  const t = typeof tag === "string" ? tag.trim() : "";
  if (t.length > 0) return t;
  return "astrofocus-push";
}

function resolveNotificationRenotify(renotify) {
  return typeof renotify === "boolean" ? renotify : true;
}

/** 同一 kind の再送だけ close。logicalTag 共有では閉じない */
function isSameScheduleSlotNotification(n, displayTag, kind) {
  const tag = String(n.tag || "");
  const recoverTag = `${displayTag}__recover`;
  if (tag === displayTag || tag === recoverTag) return true;
  const dataKind =
    n.data && typeof n.data.kind === "string" ? n.data.kind.trim() : "";
  const k = typeof kind === "string" ? kind.trim() : "";
  if (k && dataKind && dataKind === k) return true;
  if (k && tag.startsWith(`astrofocus-slot:${k}#`)) return true;
  return false;
}

async function showAstrofocusNotification(title, options) {
  const logicalTag =
    typeof options.tag === "string" ? options.tag : "astrofocus-push";
  const kind =
    typeof options.kind === "string"
      ? options.kind
      : options.data && typeof options.data.kind === "string"
        ? options.data.kind
        : "";
  const displayTag = resolveNotificationDisplayTag(kind, logicalTag);
  const renotify = resolveNotificationRenotify(options.renotify);
  const data = {
    ...(options.data && typeof options.data === "object" ? options.data : {}),
    logicalTag,
    kind,
    slotId: displayTag,
  };

  // 同一スロット再送の差し替えのみ。別スロットは件数・到着順でも消さない。
  try {
    const existing = await self.registration.getNotifications();
    for (const n of existing) {
      if (!isSameScheduleSlotNotification(n, displayTag, kind)) continue;
      try {
        n.close();
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }

  const attempt = async (tag) => {
    await self.registration.showNotification(title, {
      ...options,
      tag,
      renotify,
      data,
    });
  };

  try {
    await attempt(displayTag);
    return true;
  } catch (error) {
    console.error("[sw] showNotification failed, recovering", error);
  }

  // 他スロットを消さず、同一スロットの recover tag だけ試す
  try {
    await attempt(`${displayTag}__recover`);
    return true;
  } catch (error2) {
    console.error("[sw] showNotification slot-recover failed", error2);
    return false;
  }
}

async function broadcastToClients(message) {
  try {
    const clients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of clients) {
      try {
        client.postMessage(message);
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

/** iOS/ブラウザが購読をローテートしたとき、端末に古い endpoint を残さない */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keyRes = await fetch("/api/push/vapid-public-key", {
          credentials: "same-origin",
        });
        if (!keyRes.ok) return;
        const keyData = await keyRes.json();
        const publicKey =
          keyData && typeof keyData.publicKey === "string"
            ? keyData.publicKey
            : null;
        if (!publicKey) return;

        const padding = "=".repeat((4 - (publicKey.length % 4)) % 4);
        const base64 = (publicKey + padding)
          .replace(/-/g, "+")
          .replace(/_/g, "/");
        const raw = atob(base64);
        const applicationServerKey = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) {
          applicationServerKey[i] = raw.charCodeAt(i);
        }

        const sub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        const json = sub.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;

        await fetch("/api/push/subscribe", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: {
              p256dh: json.keys.p256dh,
              auth: json.keys.auth,
            },
            userAgent: self.navigator?.userAgent ?? "",
          }),
        });
      } catch (error) {
        console.warn("[sw] pushsubscriptionchange resubscribe failed", error);
      }
    })()
  );
});

async function broadcastMinimalProbe(message) {
  try {
    const clients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of clients) {
      try {
        client.postMessage(message);
      } catch {
        /* ignore */
      }
    }
  } catch (error) {
    console.warn("[sw][push-minimal] broadcast failed", error);
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification.data?.url || "/home";
  let targetUrl = rawUrl;
  try {
    targetUrl = new URL(rawUrl, self.location.origin).href;
  } catch {
    targetUrl = self.location.origin + "/home";
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          try {
            if (new URL(client.url).origin !== self.location.origin) continue;
            if (!("focus" in client)) continue;

            let navigated = false;
            if ("navigate" in client && typeof client.navigate === "function") {
              try {
                await client.navigate(targetUrl);
                navigated = true;
              } catch {
                /* navigate 非対応・失敗時は postMessage にフォールバック */
              }
            }
            // iOS 等で navigate が無い／失敗しても、アプリ側で復帰ルートを処理する
            if (!navigated && "postMessage" in client) {
              try {
                client.postMessage({
                  type: "ASTROFOCUS_NOTIFICATION_NAV",
                  url: targetUrl,
                });
              } catch {
                /* noop */
              }
            }
            return client.focus();
          } catch {
            /* noop */
          }
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "PURGE_LEGACY_SCHEDULES") {
    void purgeLegacyIndexedDb();
  }
});
