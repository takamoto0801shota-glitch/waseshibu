"use client";

import { useEffect } from "react";

/** デザイン基準幅（iPhone 14 相当）。コメントの 390×844 と揃える */
const DESIGN_WIDTH = 390;
const BASE_PX = 16;
const MIN_PX = 14.5;
const MAX_PX = 17.5;
/** これ以上はデスクトップ扱い（固定 16px） */
const DESKTOP_MIN = 768;

/**
 * 端末差・システム文字サイズ・ズームで rem 全体が別物になるのを防ぐ。
 * スマホは 390px 基準でルート font-size だけ揃え、ボタン等の見た目を統一する。
 *
 * 注意: これは「横幅に対する UI スケール」だけ。画面の高さ（100dvh 固定など）は
 * いじらない。高さを端末で無理に揃えると下端セーフエリアが途切れる副作用になる。
 */
export function applyViewportRootFontSize(): void {
  if (typeof document === "undefined") return;
  const width =
    document.documentElement.clientWidth ||
    window.innerWidth ||
    DESIGN_WIDTH;

  if (width >= DESKTOP_MIN) {
    document.documentElement.style.fontSize = `${BASE_PX}px`;
    return;
  }

  const scaled = (width / DESIGN_WIDTH) * BASE_PX;
  const next = Math.min(MAX_PX, Math.max(MIN_PX, scaled));
  document.documentElement.style.fontSize = `${next}px`;
}

export function ViewportRootFont() {
  useEffect(() => {
    let lastWidth = 0;

    const sync = () => {
      const width =
        document.documentElement.clientWidth ||
        window.innerWidth ||
        DESIGN_WIDTH;
      // アドレスバー伸縮など高さだけの変化では触らない（副作用防止）
      if (width === lastWidth) return;
      lastWidth = width;
      applyViewportRootFontSize();
    };

    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    window.visualViewport?.addEventListener("resize", sync);

    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      window.visualViewport?.removeEventListener("resize", sync);
    };
  }, []);

  return null;
}
