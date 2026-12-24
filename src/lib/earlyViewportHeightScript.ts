/**
 * ④ JS で高さを書かない。観測用 data と旧変数の掃除だけ。
 */
export function getEarlyViewportHeightScript(): string {
  const buildId =
    process.env.NEXT_PUBLIC_APP_BUILD_ID ||
    process.env.NEXT_PUBLIC_RAILWAY_GIT_COMMIT_SHA ||
    "dev";

  return `(function(){
  try {
    var root = document.documentElement;
    var canvas = "#0a1424";
    root.style.backgroundColor = canvas;
    root.style.background = canvas;
    root.dataset.afBuild = ${JSON.stringify(buildId)};
    try {
      var storedLocale = localStorage.getItem("astrofocus_locale");
      if (storedLocale === "en" || storedLocale === "ja") {
        document.cookie = "astrofocus_locale=" + storedLocale + "; path=/; max-age=31536000; SameSite=Lax";
      }
    } catch (e) {}

    function isStandalone() {
      try {
        if (window.matchMedia("(display-mode: standalone)").matches) return true;
        if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
        if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
      } catch (e) {}
      return !!(window.navigator && window.navigator.standalone);
    }
    function sync() {
      root.dataset.afDisplay = isStandalone() ? "standalone" : "browser";
      root.style.removeProperty("--af-standalone-height");
      root.style.removeProperty("--app-lock-height");
      root.style.removeProperty("--app-height");
      root.style.removeProperty("--app-paint-height");
    }
    sync();
    window.addEventListener("resize", sync, { passive: true });
    window.addEventListener("orientationchange", sync, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", sync, { passive: true });
      window.visualViewport.addEventListener("scroll", sync, { passive: true });
    }
  } catch (e) {}
})();`;
}