import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor は SSR の Next を包むだけ。
 * ネイティブ WebView は Railway 本番を読み込む（output: 'export' は使わない）。
 */
const serverUrl =
  process.env.CAPACITOR_SERVER_URL?.trim() ||
  "https://atlas-production-c8d3.up.railway.app";

/** Web の --app-canvas / theme-color と揃える（未塗装帯を白にしない） */
const ASTROFOCUS_CANVAS = "#0a1424";

const config: CapacitorConfig = {
  appId: "app.astrofocus.mobile",
  appName: "AstroFocus",
  // server.url 利用時も CLI が要求するプレースホルダ（実体の画面は本番 URL）
  webDir: "capacitor-www",
  // WKWebView / scrollView の未塗装帯（status bar・home indicator）
  backgroundColor: ASTROFOCUS_CANVAS,
  server: {
    url: serverUrl,
    cleartext: false,
  },
  ios: {
    // automatic だと safe-area 分だけ WebView が縮み、背後の systemBackground（白）が見える
    contentInset: "never",
    backgroundColor: ASTROFOCUS_CANVAS,
    preferredContentMode: "mobile",
  },
  plugins: {
    LocalNotifications: {
      smallIcon: "ic_stat_icon_config_sample",
      iconColor: "#D4A017",
    },
    // DARK = 濃い背景向け（ステータスバーは lightContent＝白アイコン）
    SystemBars: {
      style: "DARK",
    },
  },
};

export default config;
