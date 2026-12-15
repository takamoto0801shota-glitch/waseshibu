"use client";

import { useEffect, useState, type CSSProperties } from "react";

type RectJson = {
  top: number;
  bottom: number;
  height: number;
  left: number;
  right: number;
  width: number;
};

type ComputedBox = {
  height: string;
  minHeight: string;
  maxHeight: string;
  position: string;
  bottom: string;
  paddingBottom: string;
  marginBottom: string;
  overflow: string;
  boxSizing: string;
  transform: string;
};

type ElementProbe = {
  label: string;
  found: boolean;
  selector: string | null;
  tag: string | null;
  className: string | null;
  rect: RectJson | null;
  computed: ComputedBox | null;
};

type LayoutDebugSnapshot = {
  capturedAt: string;
  href: string;
  displayMode: string;
  standaloneMatch: boolean;
  navigatorStandalone: boolean;
  safeAreaInsetBottomPx: number;
  window: {
    innerHeight: number;
    outerHeight: number;
    devicePixelRatio: number;
  };
  documentElement: {
    clientHeight: number;
    scrollHeight: number;
  };
  body: {
    clientHeight: number;
    scrollHeight: number;
  };
  visualViewport: {
    height: number | null;
    offsetTop: number | null;
    scale: number | null;
  };
  screen: {
    height: number;
    availHeight: number;
  };
  elements: ElementProbe[];
  gaps: {
    innerHeightMinusShellBottom: number | null;
    innerHeightMinusNavBottom: number | null;
    shellBottomMinusNavBottom: number | null;
  };
  diagnosis: string;
};

function rectJson(r: DOMRect): RectJson {
  return {
    top: r.top,
    bottom: r.bottom,
    height: r.height,
    left: r.left,
    right: r.right,
    width: r.width,
  };
}

function computedBox(el: Element): ComputedBox {
  const cs = getComputedStyle(el);
  return {
    height: cs.height,
    minHeight: cs.minHeight,
    maxHeight: cs.maxHeight,
    position: cs.position,
    bottom: cs.bottom,
    paddingBottom: cs.paddingBottom,
    marginBottom: cs.marginBottom,
    overflow: cs.overflow,
    boxSizing: cs.boxSizing,
    transform: cs.transform,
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

function probeElement(
  label: string,
  el: Element | null,
  selector: string | null
): ElementProbe {
  if (!el) {
    return {
      label,
      found: false,
      selector,
      tag: null,
      className: null,
      rect: null,
      computed: null,
    };
  }
  return {
    label,
    found: true,
    selector,
    tag: el.tagName.toLowerCase(),
    className: (el as HTMLElement).className || null,
    rect: rectJson(el.getBoundingClientRect()),
    computed: computedBox(el),
  };
}

/** コード上の実セレクタのみ。存在しなければ未特定 */
function findAppShell(): { el: HTMLElement | null; selector: string | null } {
  const candidates: Array<[string, string]> = [
    [".home-shell", ".home-shell"],
    [".page-shell-scroll", ".page-shell-scroll"],
    [".app-screen-shell", ".app-screen-shell"],
  ];
  for (const [sel, label] of candidates) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el) return { el, selector: label };
  }
  return { el: null, selector: null };
}

function findMain(shell: HTMLElement | null): {
  el: HTMLElement | null;
  selector: string | null;
} {
  if (shell) {
    const inShell =
      shell.querySelector<HTMLElement>("main.home-shell__main") ??
      shell.querySelector<HTMLElement>("main.page-shell-scroll__main") ??
      shell.querySelector<HTMLElement>("main");
    if (inShell) {
      const cls = inShell.className || "";
      const selector = cls
        ? `main.${cls.trim().split(/\s+/).join(".")}`
        : "main (inside shell)";
      return { el: inShell, selector };
    }
  }
  const anyMain = document.querySelector<HTMLElement>("main");
  return {
    el: anyMain,
    selector: anyMain ? "main" : null,
  };
}

function findBottomNav(): { el: HTMLElement | null; selector: string | null } {
  const byClass = document.querySelector<HTMLElement>("nav.bottom-dock");
  if (byClass) return { el: byClass, selector: "nav.bottom-dock" };
  return { el: null, selector: null };
}

/** AppRouteGuard はラッパー DOM を持たない。body 直下の最初のシェルをルート相当とする */
function findRouteRoot(
  shell: HTMLElement | null
): { el: HTMLElement | null; selector: string | null } {
  if (shell) {
    return {
      el: shell,
      selector: shell.classList.contains("home-shell")
        ? ".home-shell"
        : shell.classList.contains("page-shell-scroll")
          ? ".page-shell-scroll"
          : shell.classList.contains("app-screen-shell")
            ? ".app-screen-shell"
            : null,
    };
  }
  return { el: null, selector: null };
}

function detectDisplayMode(): string {
  try {
    if (window.matchMedia("(display-mode: standalone)").matches) {
      return "standalone";
    }
    if (window.matchMedia("(display-mode: fullscreen)").matches) {
      return "fullscreen";
    }
    if (window.matchMedia("(display-mode: minimal-ui)").matches) {
      return "minimal-ui";
    }
    if (window.matchMedia("(display-mode: browser)").matches) {
      return "browser";
    }
  } catch {
    /* ignore */
  }
  return "unknown";
}

export function collectLayoutDebugSnapshot(): LayoutDebugSnapshot {
  const vv = window.visualViewport;
  const shell = findAppShell();
  const routeRoot = findRouteRoot(shell.el);
  const main = findMain(shell.el);
  const nav = findBottomNav();

  const elements: ElementProbe[] = [
    probeElement("html", document.documentElement, "html"),
    probeElement("body", document.body, "body"),
    probeElement(
      "routeRoot / appShell",
      routeRoot.el,
      routeRoot.selector
    ),
    probeElement("shell", shell.el, shell.selector),
    probeElement("main", main.el, main.selector),
    probeElement("bottomNav", nav.el, nav.selector),
  ];

  const shellBottom = shell.el?.getBoundingClientRect().bottom ?? null;
  const navBottom = nav.el?.getBoundingClientRect().bottom ?? null;
  const innerH = window.innerHeight;

  return {
    capturedAt: new Date().toISOString(),
    href: window.location.href,
    displayMode: detectDisplayMode(),
    standaloneMatch: window.matchMedia("(display-mode: standalone)").matches,
    navigatorStandalone: Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone
    ),
    safeAreaInsetBottomPx: readSafeAreaInsetBottomPx(),
    window: {
      innerHeight: window.innerHeight,
      outerHeight: window.outerHeight,
      devicePixelRatio: window.devicePixelRatio,
    },
    documentElement: {
      clientHeight: document.documentElement.clientHeight,
      scrollHeight: document.documentElement.scrollHeight,
    },
    body: {
      clientHeight: document.body.clientHeight,
      scrollHeight: document.body.scrollHeight,
    },
    visualViewport: {
      height: vv?.height ?? null,
      offsetTop: vv?.offsetTop ?? null,
      scale: vv?.scale ?? null,
    },
    screen: {
      height: window.screen.height,
      availHeight: window.screen.availHeight,
    },
    elements,
    gaps: {
      innerHeightMinusShellBottom:
        shellBottom != null ? innerH - shellBottom : null,
      innerHeightMinusNavBottom:
        navBottom != null ? innerH - navBottom : null,
      shellBottomMinusNavBottom:
        shellBottom != null && navBottom != null
          ? shellBottom - navBottom
          : null,
    },
    diagnosis: diagnoseBottomGap({
      navBottom,
      shellBottom,
      innerH,
      safeArea: readSafeAreaInsetBottomPx(),
      navPosition: nav.el
        ? getComputedStyle(nav.el).position
        : null,
    }),
  };
}

function diagnoseBottomGap(input: {
  navBottom: number | null;
  shellBottom: number | null;
  innerH: number;
  safeArea: number;
  navPosition: string | null;
}): string {
  const { navBottom, shellBottom, innerH, safeArea, navPosition } = input;
  if (navBottom == null) {
    return "NO_NAV — ドック無し画面（CTA 帯を確認）";
  }
  const gapBelowNav = innerH - navBottom;
  if (gapBelowNav > safeArea + 2) {
    return `NAV_FLOATS — ドック下に ${gapBelowNav.toFixed(1)}px の空き（position=${navPosition ?? "?"}）。viewport 下端に届いていない`;
  }
  if (shellBottom != null && innerH - shellBottom > 2) {
    return `SHELL_SHORT — シェルが viewport より ${(innerH - shellBottom).toFixed(1)}px 短い`;
  }
  if (navPosition !== "fixed") {
    return `NAV_NOT_FIXED — 期待 position:fixed / 実際=${navPosition ?? "?"}`;
  }
  return "OK_OR_SAFE_AREA_ONLY — ドック下端≈viewport。残る帯は safe-area 塗り漏れの可能性";
}

function isDebugLayoutEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("debugLayout") === "1") return true;
    if (window.localStorage.getItem("astrofocus:debugLayout") === "1") {
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function fmt(n: number | null | undefined, digits = 1): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toFixed(digits);
}

/** Clipboard API → textarea fallback。必ず計測 JSON 文字列そのものをコピーする。 */
async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* fall through to execCommand */
    }
  }

  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "0";
  ta.style.left = "0";
  ta.style.width = "1px";
  ta.style.height = "1px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  const ok = document.execCommand("copy");
  document.body.removeChild(ta);
  if (!ok) {
    throw new Error("clipboard.writeText and execCommand('copy') both failed");
  }
}

/**
 * 実機レイアウト診断。有効化: ?debugLayout=1
 * 空白修正用の CSS 変更はしない（計測のみ）。
 */
export function LayoutDebugHost() {
  const [enabled, setEnabled] = useState(false);
  const [snap, setSnap] = useState<LayoutDebugSnapshot | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  useEffect(() => {
    setEnabled(isDebugLayoutEnabled());
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const run = () => {
      const next = collectLayoutDebugSnapshot();
      setSnap(next);
      console.log("[debugLayout] snapshot", next);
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

  const panel: CSSProperties = {
    position: "fixed",
    left: 8,
    right: 8,
    bottom: 8,
    zIndex: 99999,
    maxHeight: collapsed ? 40 : "42vh",
    overflow: collapsed ? "hidden" : "auto",
    WebkitOverflowScrolling: "touch",
    background: "rgba(0,0,0,0.88)",
    color: "#d7ffe7",
    fontSize: 11,
    lineHeight: 1.35,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    borderRadius: 10,
    border: "1px solid rgba(120,255,180,0.35)",
    padding: collapsed ? "8px 10px" : "10px 10px 12px",
    pointerEvents: "auto",
  };

  const row = (k: string, v: string | number | null | undefined) => (
    <div
      key={k}
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 8,
        borderBottom: "1px solid rgba(255,255,255,0.06)",
        padding: "2px 0",
      }}
    >
      <span style={{ color: "#9ad4b0" }}>{k}</span>
      <span style={{ textAlign: "right", wordBreak: "break-all" }}>
        {v == null ? "—" : String(v)}
      </span>
    </div>
  );

  return (
    <div style={panel} role="status" aria-label="layout debug">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: collapsed ? 0 : 6,
          gap: 8,
        }}
      >
        <strong style={{ color: "#fff" }}>debugLayout=1</strong>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            style={btnStyle}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? "開く" : "畳む"}
          </button>
          <button
            type="button"
            style={btnStyle}
            onClick={() => {
              void (async () => {
                const text = JSON.stringify(snap, null, 2);
                if (!text.startsWith("{")) {
                  setCopyStatus("error: JSON stringify failed");
                  return;
                }
                try {
                  await copyTextToClipboard(text);
                  setCopyStatus(`copied ${text.length} chars (JSON)`);
                  console.log("[debugLayout] copied JSON\n" + text);
                } catch (err) {
                  const msg =
                    err instanceof Error ? err.message : String(err);
                  setCopyStatus(`copy failed: ${msg}`);
                  console.error("[debugLayout] copy failed", err);
                }
              })();
            }}
          >
            Copy JSON
          </button>
          <button
            type="button"
            style={btnStyle}
            onClick={() => {
              try {
                localStorage.removeItem("astrofocus:debugLayout");
              } catch {
                /* ignore */
              }
              const url = new URL(window.location.href);
              url.searchParams.delete("debugLayout");
              window.location.replace(url.toString());
            }}
          >
            閉じる
          </button>
        </div>
      </div>

      {copyStatus ? (
        <div
          style={{
            marginBottom: 6,
            color: copyStatus.startsWith("copy failed") || copyStatus.startsWith("error:")
              ? "#ff8a8a"
              : "#9ad4b0",
            wordBreak: "break-all",
          }}
        >
          {copyStatus}
        </div>
      ) : null}

      {!collapsed ? (
        <>
          {row("diagnosis", snap.diagnosis)}
          {row("href", snap.href)}
          {row(
            "afBuild",
            typeof document !== "undefined"
              ? document.documentElement.dataset.afBuild ?? "—"
              : "—"
          )}
          {row(
            "afDisplay",
            typeof document !== "undefined"
              ? document.documentElement.dataset.afDisplay ?? "—"
              : "—"
          )}
          {row(
            "afVvScale",
            typeof document !== "undefined"
              ? document.documentElement.dataset.afVvScale ?? "—"
              : "—"
          )}
          {row("displayMode", snap.displayMode)}
          {row("standaloneMatch", String(snap.standaloneMatch))}
          {row("navigator.standalone", String(snap.navigatorStandalone))}
          {row("safe-area-inset-bottom px", fmt(snap.safeAreaInsetBottomPx))}
          {row("window.innerHeight", snap.window.innerHeight)}
          {row("window.outerHeight", snap.window.outerHeight)}
          {row(
            "documentElement.clientHeight",
            snap.documentElement.clientHeight
          )}
          {row(
            "documentElement.scrollHeight",
            snap.documentElement.scrollHeight
          )}
          {row("body.clientHeight", snap.body.clientHeight)}
          {row("body.scrollHeight", snap.body.scrollHeight)}
          {row("visualViewport.height", snap.visualViewport.height)}
          {row("visualViewport.offsetTop", snap.visualViewport.offsetTop)}
          {row("visualViewport.scale", snap.visualViewport.scale)}
          {row("devicePixelRatio", snap.window.devicePixelRatio)}
          {row("screen.height", snap.screen.height)}
          {row("screen.availHeight", snap.screen.availHeight)}
          {row(
            "gap: innerH - shell.bottom",
            snap.gaps.innerHeightMinusShellBottom == null
              ? "未特定"
              : fmt(snap.gaps.innerHeightMinusShellBottom)
          )}
          {row(
            "gap: innerH - nav.bottom",
            snap.gaps.innerHeightMinusNavBottom == null
              ? "未特定"
              : fmt(snap.gaps.innerHeightMinusNavBottom)
          )}
          {row(
            "gap: shell.bottom - nav.bottom",
            snap.gaps.shellBottomMinusNavBottom == null
              ? "未特定"
              : fmt(snap.gaps.shellBottomMinusNavBottom)
          )}

          {snap.elements.map((el) => (
            <div key={el.label} style={{ marginTop: 8 }}>
              <div style={{ color: "#fff", fontWeight: 700 }}>
                {el.label}
                {!el.found ? " — 未特定" : ""}
              </div>
              {el.found ? (
                <>
                  {row("selector", el.selector)}
                  {row("class", el.className)}
                  {row(
                    "rect top/bottom/height",
                    el.rect
                      ? `${fmt(el.rect.top)} / ${fmt(el.rect.bottom)} / ${fmt(el.rect.height)}`
                      : "—"
                  )}
                  {row("computed.height", el.computed?.height)}
                  {row("computed.minHeight", el.computed?.minHeight)}
                  {row("computed.maxHeight", el.computed?.maxHeight)}
                  {row("computed.position", el.computed?.position)}
                  {row("computed.bottom", el.computed?.bottom)}
                  {row("computed.paddingBottom", el.computed?.paddingBottom)}
                  {row("computed.marginBottom", el.computed?.marginBottom)}
                  {row("computed.overflow", el.computed?.overflow)}
                  {row("computed.boxSizing", el.computed?.boxSizing)}
                  {row("computed.transform", el.computed?.transform)}
                </>
              ) : (
                row("selector tried", el.selector ?? "なし")
              )}
            </div>
          ))}
        </>
      ) : null}
    </div>
  );
}

const btnStyle: CSSProperties = {
  background: "rgba(255,255,255,0.1)",
  border: "1px solid rgba(255,255,255,0.25)",
  color: "#fff",
  borderRadius: 6,
  padding: "2px 8px",
  fontSize: 11,
};
