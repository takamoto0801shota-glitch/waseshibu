"use client";

import { useEffect, useState } from "react";

export type DockLayoutProbeSnapshot = {
  capturedAt: string;
  href: string;
  userAgent: string;
  window: {
    innerHeight: number;
    outerHeight: number;
    innerWidth: number;
  };
  documentElement: {
    clientHeight: number;
    scrollHeight: number;
  };
  body: {
    clientHeight: number;
    scrollHeight: number;
    rect: DOMRectJson;
    computed: BoxComputed;
  };
  visualViewport: {
    height: number | null;
    width: number | null;
    offsetTop: number | null;
    offsetLeft: number | null;
    scale: number | null;
  };
  safeAreaInsetBottomPx: number;
  bottomNav: {
    found: boolean;
    rect: DOMRectJson | null;
    height: number | null;
    computed: BoxComputed | null;
    className: string | null;
  };
  bottomNavParent: {
    tag: string | null;
    className: string | null;
    rect: DOMRectJson | null;
    computed: BoxComputed | null;
  };
  gaps: {
    innerHeightMinusNavBottom: number | null;
    visualViewportHeightMinusNavBottom: number | null;
    documentElementClientHeightMinusNavBottom: number | null;
    unintendedBeyondSafeArea_inner: number | null;
    unintendedBeyondSafeArea_vv: number | null;
    unintendedBeyondSafeArea_doc: number | null;
  };
  siblingsAfterNav: Array<{
    tag: string;
    className: string;
    rect: DOMRectJson;
    textPreview: string;
  }>;
  elementsNearBottom: Array<{
    tag: string;
    className: string;
    id: string;
    rect: DOMRectJson;
    distanceFromWindowBottom: number;
  }>;
};

type DOMRectJson = {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
};

type BoxComputed = {
  height: string;
  minHeight: string;
  maxHeight: string;
  paddingTop: string;
  paddingBottom: string;
  marginTop: string;
  marginBottom: string;
  position: string;
  top: string;
  bottom: string;
  transform: string;
  display: string;
  flex: string;
  boxSizing: string;
};

function rectJson(r: DOMRect): DOMRectJson {
  return {
    top: r.top,
    right: r.right,
    bottom: r.bottom,
    left: r.left,
    width: r.width,
    height: r.height,
  };
}

function boxComputed(el: Element): BoxComputed {
  const cs = getComputedStyle(el);
  return {
    height: cs.height,
    minHeight: cs.minHeight,
    maxHeight: cs.maxHeight,
    paddingTop: cs.paddingTop,
    paddingBottom: cs.paddingBottom,
    marginTop: cs.marginTop,
    marginBottom: cs.marginBottom,
    position: cs.position,
    top: cs.top,
    bottom: cs.bottom,
    transform: cs.transform,
    display: cs.display,
    flex: cs.flex,
    boxSizing: cs.boxSizing,
  };
}

function readSafeAreaInsetBottomPx(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;left:0;bottom:0;width:0;height:0;padding:0;margin:0;border:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)";
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return px;
}

function findBottomNav(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>("nav.bottom-dock") ??
    document.querySelector<HTMLElement>('[aria-label] .bottom-dock') ??
    document.querySelector<HTMLElement>("nav[aria-label]")
  );
}

export function collectDockLayoutProbe(): DockLayoutProbeSnapshot {
  const vv = window.visualViewport;
  const nav = findBottomNav();
  const parent = nav?.parentElement ?? null;
  const safe = readSafeAreaInsetBottomPx();
  const navRect = nav ? nav.getBoundingClientRect() : null;

  const siblingsAfterNav: DockLayoutProbeSnapshot["siblingsAfterNav"] = [];
  if (nav?.parentElement) {
    let sib = nav.nextElementSibling;
    while (sib) {
      const r = sib.getBoundingClientRect();
      siblingsAfterNav.push({
        tag: sib.tagName.toLowerCase(),
        className: typeof sib.className === "string" ? sib.className : "",
        rect: rectJson(r),
        textPreview: (sib.textContent || "").trim().slice(0, 40),
      });
      sib = sib.nextElementSibling;
    }
  }

  const elementsNearBottom: DockLayoutProbeSnapshot["elementsNearBottom"] = [];
  const all = document.body.querySelectorAll<HTMLElement>("*");
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.height <= 0 || r.width <= 0) continue;
    const dist = window.innerHeight - r.bottom;
    // 画面下端付近に食い込んでいる／下端より上に近い大きめ要素
    if (dist >= -2 && dist <= 140 && r.height >= 8) {
      elementsNearBottom.push({
        tag: el.tagName.toLowerCase(),
        className: typeof el.className === "string" ? el.className : "",
        id: el.id || "",
        rect: rectJson(r),
        distanceFromWindowBottom: dist,
      });
    }
  }
  elementsNearBottom.sort(
    (a, b) => a.distanceFromWindowBottom - b.distanceFromWindowBottom
  );

  const gapInner =
    navRect != null ? window.innerHeight - navRect.bottom : null;
  const gapVv =
    navRect != null && vv ? vv.height - navRect.bottom : null;
  const gapDoc =
    navRect != null
      ? document.documentElement.clientHeight - navRect.bottom
      : null;

  return {
    capturedAt: new Date().toISOString(),
    href: location.href,
    userAgent: navigator.userAgent,
    window: {
      innerHeight: window.innerHeight,
      outerHeight: window.outerHeight,
      innerWidth: window.innerWidth,
    },
    documentElement: {
      clientHeight: document.documentElement.clientHeight,
      scrollHeight: document.documentElement.scrollHeight,
    },
    body: {
      clientHeight: document.body.clientHeight,
      scrollHeight: document.body.scrollHeight,
      rect: rectJson(document.body.getBoundingClientRect()),
      computed: boxComputed(document.body),
    },
    visualViewport: {
      height: vv?.height ?? null,
      width: vv?.width ?? null,
      offsetTop: vv?.offsetTop ?? null,
      offsetLeft: vv?.offsetLeft ?? null,
      scale: vv?.scale ?? null,
    },
    safeAreaInsetBottomPx: safe,
    bottomNav: {
      found: Boolean(nav),
      rect: navRect ? rectJson(navRect) : null,
      height: navRect?.height ?? null,
      computed: nav ? boxComputed(nav) : null,
      className: nav
        ? typeof nav.className === "string"
          ? nav.className
          : null
        : null,
    },
    bottomNavParent: {
      tag: parent?.tagName.toLowerCase() ?? null,
      className:
        parent && typeof parent.className === "string"
          ? parent.className
          : null,
      rect: parent ? rectJson(parent.getBoundingClientRect()) : null,
      computed: parent ? boxComputed(parent) : null,
    },
    gaps: {
      innerHeightMinusNavBottom: gapInner,
      visualViewportHeightMinusNavBottom: gapVv,
      documentElementClientHeightMinusNavBottom: gapDoc,
      unintendedBeyondSafeArea_inner:
        gapInner != null ? gapInner - safe : null,
      unintendedBeyondSafeArea_vv: gapVv != null ? gapVv - safe : null,
      unintendedBeyondSafeArea_doc: gapDoc != null ? gapDoc - safe : null,
    },
    siblingsAfterNav,
    elementsNearBottom: elementsNearBottom.slice(0, 25),
  };
}

function isProbeEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("dockProbe") === "1") return true;
    if (window.localStorage.getItem("astrofocus:dockProbe") === "1") {
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/**
 * 実機計測専用。レイアウトは一切変えない。
 * 有効化: /home?dockProbe=1 または localStorage astrofocus:dockProbe=1
 */
export function DockLayoutProbeHost() {
  const [snap, setSnap] = useState<DockLayoutProbeSnapshot | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [posted, setPosted] = useState<string>("");

  useEffect(() => {
    setEnabled(isProbeEnabled());
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const run = () => {
      const next = collectDockLayoutProbe();
      setSnap(next);
      console.log("[dockProbe] snapshot", next);
      console.table({
        "window.innerHeight": next.window.innerHeight,
        "window.outerHeight": next.window.outerHeight,
        "documentElement.clientHeight": next.documentElement.clientHeight,
        "body.clientHeight": next.body.clientHeight,
        "body.scrollHeight": next.body.scrollHeight,
        "documentElement.scrollHeight": next.documentElement.scrollHeight,
        "visualViewport.height": next.visualViewport.height,
        "visualViewport.offsetTop": next.visualViewport.offsetTop,
        "BottomNav.top": next.bottomNav.rect?.top ?? null,
        "BottomNav.bottom": next.bottomNav.rect?.bottom ?? null,
        "BottomNav.height": next.bottomNav.height,
        "innerH - nav.bottom": next.gaps.innerHeightMinusNavBottom,
        "vvH - nav.bottom": next.gaps.visualViewportHeightMinusNavBottom,
        "docH - nav.bottom": next.gaps.documentElementClientHeightMinusNavBottom,
        "safe-area-inset-bottom": next.safeAreaInsetBottomPx,
        "unintended(inner-safe)": next.gaps.unintendedBeyondSafeArea_inner,
      });

      void fetch("/api/debug/dock-layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
        keepalive: true,
      })
        .then(async (res) => {
          const j = (await res.json().catch(() => null)) as {
            ok?: boolean;
            path?: string;
          } | null;
          setPosted(
            res.ok
              ? `posted ok ${j?.path ?? ""}`
              : `posted fail ${res.status}`
          );
        })
        .catch((e) => setPosted(`posted error ${String(e)}`));
    };

    run();
    const t1 = window.setTimeout(run, 300);
    const t2 = window.setTimeout(run, 1000);
    window.addEventListener("resize", run);
    window.visualViewport?.addEventListener("resize", run);
    window.visualViewport?.addEventListener("scroll", run);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", run);
      window.visualViewport?.removeEventListener("resize", run);
      window.visualViewport?.removeEventListener("scroll", run);
    };
  }, [enabled]);

  if (!enabled || !snap) return null;

  const rows: Array<[string, string | number | null | undefined]> = [
    ["window.innerHeight", snap.window.innerHeight],
    ["window.outerHeight", snap.window.outerHeight],
    ["documentElement.clientHeight", snap.documentElement.clientHeight],
    ["body.clientHeight", snap.body.clientHeight],
    ["visualViewport.height", snap.visualViewport.height],
    ["body.scrollHeight", snap.body.scrollHeight],
    ["documentElement.scrollHeight", snap.documentElement.scrollHeight],
    ["visualViewport.offsetTop", snap.visualViewport.offsetTop],
    ["visualViewport.scale", snap.visualViewport.scale],
    ["BottomNav.top", snap.bottomNav.rect?.top],
    ["BottomNav.bottom", snap.bottomNav.rect?.bottom],
    ["BottomNav.height", snap.bottomNav.height],
    ["innerH - BottomNav.bottom", snap.gaps.innerHeightMinusNavBottom],
    ["vvH - BottomNav.bottom", snap.gaps.visualViewportHeightMinusNavBottom],
    [
      "docClientH - BottomNav.bottom",
      snap.gaps.documentElementClientHeightMinusNavBottom,
    ],
    ["safe-area-inset-bottom", snap.safeAreaInsetBottomPx],
    [
      "unintended = (innerH-nav.bottom) - safe",
      snap.gaps.unintendedBeyondSafeArea_inner,
    ],
    ["body.bottom (rect)", snap.body.rect.bottom],
    ["parent.class", snap.bottomNavParent.className],
    ["parent.paddingBottom", snap.bottomNavParent.computed?.paddingBottom],
    ["parent.height", snap.bottomNavParent.computed?.height],
    ["nav.paddingBottom", snap.bottomNav.computed?.paddingBottom],
    ["nav.position", snap.bottomNav.computed?.position],
    ["siblingsAfterNav", snap.siblingsAfterNav.length],
    ["posted", posted],
  ];

  return (
    <div
      style={{
        position: "fixed",
        left: 8,
        right: 8,
        top: 8,
        zIndex: 99999,
        maxHeight: "70vh",
        overflow: "auto",
        background: "rgba(0,0,0,0.92)",
        color: "#b8f5ff",
        font: "11px/1.35 ui-monospace, Menlo, monospace",
        border: "1px solid #2a6a7a",
        borderRadius: 10,
        padding: 10,
        WebkitOverflowScrolling: "touch",
      }}
    >
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <strong style={{ color: "#fff" }}>dockProbe</strong>
        <button
          type="button"
          style={{ marginLeft: "auto" }}
          onClick={() => {
            const text = rows.map(([k, v]) => `${k}\t${v}`).join("\n");
            void navigator.clipboard?.writeText(
              JSON.stringify(snap, null, 2)
            );
            console.log("[dockProbe] copied\n" + text);
          }}
        >
          copy JSON
        </button>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.removeItem("astrofocus:dockProbe");
            } catch {
              /* ignore */
            }
            const url = new URL(location.href);
            url.searchParams.delete("dockProbe");
            location.href = url.toString();
          }}
        >
          close
        </button>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td style={{ padding: "2px 6px", color: "#8ab" }}>{k}</td>
              <td style={{ padding: "2px 6px", color: "#fff" }}>
                {v == null ? "null" : String(v)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
