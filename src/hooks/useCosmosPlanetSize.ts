"use client";

import { useEffect, useState } from "react";

/** 面積を 0.8 倍にするため、一辺は √0.8 */
const AREA_SCALE = Math.sqrt(0.8);

/**
 * ホーム・勉強開始・勉強中・/complete で共通の惑星表示サイズ。
 * どの画面でも面積を完全一致させるため、天体や進捗で分岐しない単一の式。
 * オーラ／初期ステージのぼかし分を見込んで画面幅に収める。
 */
export function calcCosmosPlanetSize(w: number, h: number) {
  return Math.round(Math.min(w * 0.68, h * 0.34, 280) * AREA_SCALE);
}

/**
 * 惑星の表示サイズ。初回描画から実寸を返し、マウント直後に
 * 220→実寸のように跳ねて位置がぶれるのを防ぐ。
 */
export function useCosmosPlanetSize() {
  const [size, setSize] = useState(() => {
    if (typeof window === "undefined") return Math.round(240 * AREA_SCALE);
    return calcCosmosPlanetSize(window.innerWidth, window.innerHeight);
  });

  useEffect(() => {
    const update = () => {
      setSize(calcCosmosPlanetSize(window.innerWidth, window.innerHeight));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return size;
}

/** /complete も勉強中と同じサイズ（単一式に同期） */
export function useClosingPlanetSize() {
  return useCosmosPlanetSize();
}
