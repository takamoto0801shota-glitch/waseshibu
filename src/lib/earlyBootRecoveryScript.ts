/**
 * React より前に動くインライン防衛。
 * メインチャンク自体が 404 でも、このスクリプトは HTML に埋まっている。
 * ついでにルート font-size を先に固定し、FOUC 的なサイズ跳ねを防ぐ。
 */
export function getEarlyBootRecoveryScript(): string {
  // minify しない可読版（レイアウト埋め込み用）
  return `(function(){
  try {
    var DESIGN=390, BASE=16, MIN=14.5, MAX=17.5, DESKTOP=768;
    var w = document.documentElement.clientWidth || window.innerWidth || DESIGN;
    var px = BASE;
    if (w < DESKTOP) {
      px = (w / DESIGN) * BASE;
      if (px < MIN) px = MIN;
      if (px > MAX) px = MAX;
    }
    document.documentElement.style.fontSize = px + "px";
  } catch (e) {}
  try {
    var STAGE_KEY = "af_boot_reload_stage_v2";
    var FLAG_KEY = "af_boot_reload_v2";
    function msg(x){
      if (x == null) return "";
      if (typeof x === "string") return x;
      if (x && typeof x === "object") {
        return String(x.name || "") + " " + String(x.message || x.reason || "");
      }
      return String(x);
    }
    function isStale(raw){
      var m = msg(raw).toLowerCase();
      if (!m) return false;
      return (
        m.indexOf("loading chunk") !== -1 ||
        m.indexOf("chunkloaderror") !== -1 ||
        m.indexOf("loading css chunk") !== -1 ||
        m.indexOf("failed to fetch dynamically imported module") !== -1 ||
        m.indexOf("error loading dynamically imported module") !== -1 ||
        m.indexOf("importing a module script failed") !== -1 ||
        m.indexOf("failed to load module script") !== -1 ||
        m.indexOf("module script failed") !== -1 ||
        (m.indexOf("unexpected token") !== -1 && (m.indexOf("<") !== -1 || m.indexOf("<!") !== -1)) ||
        m.indexOf("is not a valid javascript") !== -1 ||
        m.indexOf("failed to load chunk") !== -1
      );
    }
    function stage(){
      try { return Number(sessionStorage.getItem(STAGE_KEY) || "0") || 0; }
      catch (e) { return 0; }
    }
    function bump(next){
      try {
        sessionStorage.setItem(STAGE_KEY, String(next));
        sessionStorage.setItem(FLAG_KEY, "1");
      } catch (e) {}
    }
    function recover(why){
      var s = stage();
      if (s >= 2) return;
      bump(s + 1);
      try {
        var u = new URL(location.href);
        u.searchParams.set("_afbust", String(Date.now()) + "-" + s);
        u.searchParams.set("_afwhy", String(why || "early").slice(0, 40));
        location.replace(u.toString());
      } catch (e) {
        location.reload();
      }
    }
    window.addEventListener("error", function(ev){
      var text = msg(ev && (ev.message || ev.error));
      if (isStale(text) || isStale(ev && ev.error)) {
        recover("early-error");
      }
    }, true);
    window.addEventListener("unhandledrejection", function(ev){
      if (isStale(ev && ev.reason)) recover("early-rejection");
    });
  } catch (e) {}
})();`;
}
