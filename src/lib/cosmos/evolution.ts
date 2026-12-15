import type { CelestialId, FormationStage } from "./types";
import { formationStage } from "./progress";

export type { FormationStage };

/** 進捗%に対応する4段階（クリーンな視覚進化） */
export function resolveFormationStage(progress01: number): FormationStage {
  return formationStage(progress01);
}

export interface StageVisualParams {
  stage: FormationStage;
  /** 色の彩度寄り（0=灰色岩石, 1=完成色） */
  colorMix: number;
  /** 大気ハローの不透明度 */
  atmosphereOpacity: number;
  /** リングの不透明度（土星・天王星）。0なら非表示 */
  ringOpacity: number;
  /** 完成体グロー */
  completeGlow: boolean;
  /** 岩石フェーズの明度抑え */
  rockDarken: number;
  /** サイズ感（心理用のわずかなスケール） */
  presenceScale: number;
  /** 海／流体フェーズのハイライト */
  oceanSheen: number;
}

/**
 * 段階ごとのビジュアルパラメータ。
 * 実数値はスムーズに見せず段階でしっかり切り替える（クリーン進化）。
 */
export function stageVisualParams(
  progress01: number,
  id: CelestialId
): StageVisualParams {
  const stage = formationStage(progress01);
  const hasRings = id === "saturn" || id === "uranus";
  const isSun = id === "sun";

  switch (stage) {
    case "rock":
      return {
        stage,
        colorMix: 0.08,
        atmosphereOpacity: 0,
        ringOpacity: 0,
        completeGlow: false,
        rockDarken: 0.72,
        presenceScale: 0.84 + progress01 * 0.18,
        oceanSheen: 0,
      };
    case "atmosphere":
      return {
        stage,
        colorMix: 0.48,
        atmosphereOpacity: isSun ? 0.42 : 0.58,
        ringOpacity: 0,
        completeGlow: false,
        rockDarken: 0.18,
        presenceScale: 0.94,
        oceanSheen: 0,
      };
    case "ocean":
      return {
        stage,
        colorMix: 0.86,
        atmosphereOpacity: isSun ? 0.5 : 0.38,
        ringOpacity: hasRings ? 0.5 : 0,
        completeGlow: false,
        rockDarken: 0,
        presenceScale: 1,
        oceanSheen: isSun ? 0.35 : 0.7,
      };
    case "complete":
      return {
        stage,
        colorMix: 1,
        atmosphereOpacity: isSun ? 0.62 : 0.52,
        ringOpacity: hasRings ? 1 : 0,
        completeGlow: true,
        rockDarken: 0,
        presenceScale: 1.05,
        oceanSheen: 1,
      };
  }
}

/** 90% 到達で「完全体」扱いの見た目に入る */
export function isVisuallyComplete(progress01: number): boolean {
  return formationStage(progress01) === "complete";
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** なめらかな 0→1（Hermite） */
function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * 段階の「境界でパッと切り替わる」のを避けるための連続パラメータ。
 * 各フェーズの量（0..1）が進捗に応じて滑らかに増減する＝徐々に作り上がる。
 */
export interface ContinuousVisual {
  stage: FormationStage;
  /** 塵・岩石の存在感（序盤ほど大） */
  rockAmt: number;
  /** 大気モヤの量 */
  atmoAmt: number;
  /** 海／溶岩コアの覚醒量 */
  oceanAmt: number;
  /** 完成体の輝き量 */
  completeAmt: number;
  /** 外側グローの不透明度 */
  atmosphereOpacity: number;
  /** 海フェーズのハイライト */
  oceanSheen: number;
  /** リング（土星・天王星）の不透明度 */
  ringOpacity: number;
  /** わずかなスケール感 */
  presenceScale: number;
  /** 完成体グローを出すか */
  glowActive: boolean;
}

export function continuousStageParams(
  progress01: number,
  id: CelestialId
): ContinuousVisual {
  const p = clamp01(progress01);
  const isSun = id === "sun";
  const hasRings = id === "saturn" || id === "uranus";

  const rockAmt = 1 - smoothstep(0.06, 0.34, p);
  const atmoAmt = smoothstep(0.22, 0.44, p);
  const oceanAmt = smoothstep(0.5, 0.74, p);
  const completeAmt = smoothstep(0.84, 0.99, p);

  const atmosphereOpacity = Math.min(
    1,
    Math.max(
      atmoAmt * (isSun ? 0.34 : 0.48),
      oceanAmt * (isSun ? 0.5 : 0.4),
      completeAmt * (isSun ? 0.62 : 0.52)
    )
  );
  const oceanSheen = Math.min(
    1,
    oceanAmt * (isSun ? 0.35 : 0.7) + completeAmt * (isSun ? 0.6 : 0.3)
  );
  const ringOpacity = hasRings
    ? Math.min(1, oceanAmt * 0.5 + completeAmt * 0.5)
    : 0;
  const presenceScale = 0.84 + smoothstep(0, 1, p) * 0.18 + completeAmt * 0.03;

  return {
    stage: formationStage(p),
    rockAmt,
    atmoAmt,
    oceanAmt,
    completeAmt,
    atmosphereOpacity,
    oceanSheen,
    ringOpacity,
    presenceScale,
    glowActive: completeAmt > 0.5,
  };
}
