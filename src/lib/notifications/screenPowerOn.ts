/**
 * 画面電源（screen ON）を「コード上の事実」として取得できるか。
 *
 * 利用可能なシグナルの結論:
 * - Page Visibility (`document.visibilityState`):
 *   ページの表示/非表示だけ。電源ON/OFFは分からない。
 * - Screen Wake Lock (`navigator.wakeLock` / sentinel):
 *   可視ドキュメントで抑止を「要求」できるだけ。
 *   hidden になると仕様上自動 release される（タブ切替でもロックでも同じ）。
 *   したがって ACQUIRED/RELEASED を画面ON/OFFと断定してはいけない。
 * - Page Lifecycle (`frozen` 等):
 *   凍結のヒントであり、画面電源ではない。
 * - Idle Detection API (`IdleDetector.screenState`):
 *   `locked`/`unlocked` を返すが、iOS Safari / Home Screen PWA では非対応。
 *   ASTROFOCUS の主対象では取得できない。
 *
 * 以上より、現状の Web/PWA（特に iPhone PWA）では
 * 「画面がONである」ことを確実に断言できない。
 * 不明時は null を返し、呼び出し側は通知してはならない。
 */
export type ScreenPowerOn = boolean | null;

export type ScreenPowerResolution = {
  /** true=ON / false=OFF / null=判定不能 */
  screenPowerOn: ScreenPowerOn;
  /** 人間向けの根拠（ログ用） */
  basis: string;
};

export function resolveScreenPowerOn(): ScreenPowerResolution {
  return {
    screenPowerOn: null,
    basis:
      "no-reliable-api: visibility≠power; wakeLock≠power; IdleDetector unavailable on iOS PWA",
  };
}
