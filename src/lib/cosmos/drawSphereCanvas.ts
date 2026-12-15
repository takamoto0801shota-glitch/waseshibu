import type { CelestialId } from "./types";
import { continuousStageParams } from "./evolution";
import { createPlanetTextureCanvas } from "./planetTextures";

type MapPixels = {
  data: Uint8ClampedArray;
  w: number;
  h: number;
};

const mapCache = new Map<string, HTMLCanvasElement>();
const pixelCache = new WeakMap<CanvasImageSource, MapPixels>();

/** テクスチャの基準進捗（この間を補間して徐々に作り上げる） */
export const TEXTURE_ANCHORS = [0.15, 0.45, 0.75, 0.97];

/** 進捗から、隣接する2つの基準テクスチャとブレンド率を求める */
export function resolveMapBlend(progress: number): {
  seg: number;
  aProgress: number;
  bProgress: number;
  blend: number;
} {
  const p = Math.min(1, Math.max(0, progress));
  let seg = 0;
  for (let i = 0; i < TEXTURE_ANCHORS.length - 1; i++) {
    if (p >= TEXTURE_ANCHORS[i]) seg = i;
  }
  const a = TEXTURE_ANCHORS[seg];
  const b = TEXTURE_ANCHORS[seg + 1] ?? TEXTURE_ANCHORS[seg];
  const blend = b === a ? 0 : Math.min(1, Math.max(0, (p - a) / (b - a)));
  return { seg, aProgress: a, bProgress: b, blend };
}

function getMapPixels(
  map: HTMLCanvasElement | HTMLImageElement | ImageBitmap
): MapPixels | null {
  const hit = pixelCache.get(map);
  if (hit) return hit;

  const mw =
    map instanceof HTMLImageElement
      ? map.naturalWidth
      : (map as HTMLCanvasElement).width;
  const mh =
    map instanceof HTMLImageElement
      ? map.naturalHeight
      : (map as HTMLCanvasElement).height;
  if (mw <= 0 || mh <= 0) return null;

  const tmp = document.createElement("canvas");
  tmp.width = mw;
  tmp.height = mh;
  const tctx = tmp.getContext("2d", { willReadFrequently: true });
  if (!tctx) return null;
  tctx.drawImage(map as CanvasImageSource, 0, 0);
  const image = tctx.getImageData(0, 0, mw, mh);
  const pixels: MapPixels = { data: image.data, w: mw, h: mh };
  pixelCache.set(map, pixels);
  return pixels;
}

/**
 * equirectangular マップを正射影で球体として描く。
 * map2 + blend を渡すと2枚を画素単位で補間し、段階を徐々に変化させる。
 */
export function drawSphereToCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    map: HTMLCanvasElement | HTMLImageElement | ImageBitmap;
    map2?: HTMLCanvasElement | HTMLImageElement | ImageBitmap | null;
    blend?: number;
    size: number;
    rotY: number;
    rotX: number;
    id: CelestialId;
    progress: number;
    dimmed?: boolean;
    living?: boolean;
    time?: number;
  }
): void {
  const {
    map,
    map2 = null,
    blend = 0,
    size,
    rotY,
    rotX,
    id,
    progress,
    dimmed = false,
    living = false,
    time = 0,
  } = opts;
  const vis = continuousStageParams(progress, id);
  const dpr = Math.min(
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    2
  );
  const css = Math.max(8, size);
  const W = Math.max(8, Math.ceil(css * dpr));
  if (canvas.width !== W || canvas.height !== W) {
    canvas.width = W;
    canvas.height = W;
  }
  canvas.style.width = `${css}px`;
  canvas.style.height = `${css}px`;
  canvas.style.background = "transparent";

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, W);

  const cx = W / 2;
  const cy = W / 2;
  const pulse =
    living || vis.glowActive ? 1 + Math.sin(time * 1.3) * 0.018 : 1;
  const r = W * 0.47 * vis.presenceScale * pulse;
  const isSun = id === "sun";

  // —— 連続的な外側グロー（岩石ではほぼ0、徐々に出る）——
  if (!dimmed && vis.atmosphereOpacity > 0.01) {
    drawOuterGlow(ctx, cx, cy, r, id, vis, time);
  }

  const pixels = getMapPixels(map);
  if (!pixels) return;
  const { data, w: mw, h: mh } = pixels;
  const px2 =
    map2 && blend > 0.001 && map2 !== map ? getMapPixels(map2) : null;
  const useBlend = px2 ? Math.min(1, Math.max(0, blend)) : 0;

  const out = ctx.createImageData(W, W);
  const od = out.data;
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);

  for (let py = 0; py < W; py++) {
    for (let px = 0; px < W; px++) {
      const dx = (px + 0.5 - cx) / r;
      const dy = (py + 0.5 - cy) / r;
      const rr = dx * dx + dy * dy;
      const oi = (py * W + px) * 4;
      if (rr > 1) {
        od[oi + 3] = 0;
        continue;
      }

      let nx = dx;
      let ny = -dy;
      let nz = Math.sqrt(1 - rr);

      const ny1 = ny * cosX - nz * sinX;
      const nz1 = ny * sinX + nz * cosX;
      ny = ny1;
      nz = nz1;
      const nx2 = nx * cosY + nz * sinY;
      const nz2 = -nx * sinY + nz * cosY;
      nx = nx2;
      nz = nz2;

      const lon = Math.atan2(nx, nz);
      const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
      let u = lon / (Math.PI * 2) + 0.5;
      let v = 0.5 - lat / Math.PI;
      u = ((u % 1) + 1) % 1;
      v = Math.max(0, Math.min(1, v));

      const mx = Math.min(mw - 1, (u * mw) | 0);
      const my = Math.min(mh - 1, (v * mh) | 0);
      const mi = (my * mw + mx) * 4;
      let r8 = data[mi];
      let g8 = data[mi + 1];
      let b8 = data[mi + 2];

      // 2枚の基準テクスチャを画素で補間（=徐々に作り上げ）
      if (px2) {
        const mx2 = Math.min(px2.w - 1, (u * px2.w) | 0);
        const my2 = Math.min(px2.h - 1, (v * px2.h) | 0);
        const j = (my2 * px2.w + mx2) * 4;
        r8 = r8 + (px2.data[j] - r8) * useBlend;
        g8 = g8 + (px2.data[j + 1] - g8) * useBlend;
        b8 = b8 + (px2.data[j + 2] - b8) * useBlend;
      }

      // 連続フェーズによる仕上げ
      if (vis.atmoAmt > 0.01 && vis.oceanAmt < 0.9) {
        const rimFog = Math.pow(Math.sqrt(rr), 1.6) * vis.atmoAmt;
        r8 = r8 * (1 - rimFog * 0.15) + (isSun ? 255 : 170) * rimFog * 0.35;
        g8 = g8 * (1 - rimFog * 0.12) + (isSun ? 170 : 200) * rimFog * 0.4;
        b8 = b8 * (1 - rimFog * 0.08) + (isSun ? 80 : 255) * rimFog * 0.48;
      }
      if (vis.oceanSheen > 0.01) {
        const gloss = Math.pow(1 - Math.sqrt(rr), 2.2) * vis.oceanSheen;
        r8 = Math.min(255, r8 + gloss * (isSun ? 40 : 25));
        g8 = Math.min(255, g8 + gloss * (isSun ? 30 : 40));
        b8 = Math.min(255, b8 + gloss * (isSun ? 15 : 55));
      }
      if (vis.completeAmt > 0.01) {
        const hi = Math.pow(1 - Math.sqrt(rr), 1.8) * 0.2 * vis.completeAmt;
        r8 = Math.min(255, r8 + hi * 50);
        g8 = Math.min(255, g8 + hi * 45);
        b8 = Math.min(255, b8 + hi * 40);
      }

      const rim = 0.94 + (1 - Math.sqrt(rr)) * 0.08;
      r8 = Math.min(255, r8 * rim);
      g8 = Math.min(255, g8 * rim);
      b8 = Math.min(255, b8 * rim);

      if (dimmed) {
        const grey = (r8 + g8 + b8) / 3;
        r8 = grey * 0.72;
        g8 = grey * 0.74;
        b8 = grey * 0.8;
      }

      const edge = Math.sqrt(rr);
      const aa = edge > 0.9 ? Math.max(0, (1 - edge) / 0.1) : 1;

      od[oi] = r8;
      od[oi + 1] = g8;
      od[oi + 2] = b8;
      od[oi + 3] = (255 * aa) | 0;
    }
  }

  ctx.putImageData(out, 0, 0);

  // 大気の殻（徐々に濃く）
  if (!dimmed && vis.atmoAmt > 0.02) {
    drawAtmosphereShell(ctx, cx, cy, r, id, time, vis.atmoAmt);
  }
  // 海フェーズのスペキュラ帯
  if (!dimmed && vis.oceanSheen > 0.02) {
    drawOceanSpec(ctx, cx, cy, r, id, vis.oceanSheen);
  }
  // 完成体の脈動リム
  if (!dimmed && vis.completeAmt > 0.02) {
    drawCompleteHalo(ctx, cx, cy, r, id, time, vis.completeAmt);
  }
  // 土星・天王星の輪（芽生え→本輪へ徐々に）
  if (
    (id === "saturn" || id === "uranus") &&
    vis.ringOpacity > 0.02 &&
    !dimmed
  ) {
    drawRings(
      ctx,
      cx,
      cy,
      r,
      id,
      vis.completeAmt < 0.4,
      vis.ringOpacity,
      time
    );
  }
}

function drawOuterGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  id: CelestialId,
  vis: ReturnType<typeof continuousStageParams>,
  time: number
) {
  const breathe = 1 + Math.sin(time * 1.1) * (vis.glowActive ? 0.04 : 0.02);
  // キャンバス内に収める（四角い切れを防ぐ）: cx = 半幅
  const glowR = Math.min(r * 1.055, cx * 0.995) * breathe;
  const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, glowR);
  if (id === "sun") {
    const a0 = vis.atmosphereOpacity;
    g.addColorStop(0, `rgba(255,190,70,${a0})`);
    g.addColorStop(0.45, `rgba(255,140,40,${a0 * 0.45})`);
  } else {
    // ocean→complete で寒色→やや明色へ連続シフト
    const t0 = [130, 175, 255];
    const t1 = [100, 190, 230];
    const t2 = [160, 200, 255];
    const w1 = vis.oceanAmt;
    const w2 = vis.completeAmt;
    const tint = [
      t0[0] + (t1[0] - t0[0]) * w1 + (t2[0] - t0[0]) * w2,
      t0[1] + (t1[1] - t0[1]) * w1 + (t2[1] - t0[1]) * w2,
      t0[2] + (t1[2] - t0[2]) * w1 + (t2[2] - t0[2]) * w2,
    ].map((n) => Math.min(255, Math.max(0, Math.round(n))));
    g.addColorStop(
      0,
      `rgba(${tint[0]},${tint[1]},${tint[2]},${vis.atmosphereOpacity})`
    );
    g.addColorStop(
      0.55,
      `rgba(${tint[0]},${tint[1]},${tint[2]},${vis.atmosphereOpacity * 0.35})`
    );
  }
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
  ctx.fill();
}

function drawAtmosphereShell(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  id: CelestialId,
  time: number,
  amt: number
) {
  const pulse = 1 + Math.sin(time * 1.6) * 0.015;
  const outer = Math.min(r * 1.05, cx * 0.995) * pulse;
  const g = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, outer);
  const tint =
    id === "sun"
      ? "255,170,60"
      : id === "venus"
        ? "255,210,120"
        : id === "mars"
          ? "255,150,90"
          : id === "uranus" || id === "neptune"
            ? "120,210,230"
            : "150,200,255";
  g.addColorStop(0, `rgba(${tint},0)`);
  g.addColorStop(0.55, `rgba(${tint},${0.08 * amt})`);
  g.addColorStop(0.82, `rgba(${tint},${0.42 * amt})`);
  g.addColorStop(1, `rgba(${tint},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, outer, 0, Math.PI * 2);
  ctx.fill();
}

function drawOceanSpec(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  id: CelestialId,
  sheen: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createLinearGradient(
    cx - r * 0.6,
    cy - r * 0.5,
    cx + r * 0.5,
    cy + r * 0.55
  );
  const a = 0.18 * sheen;
  const tint =
    id === "sun" ? "255,220,120" : id === "mars" ? "255,180,140" : "190,230,255";
  g.addColorStop(0, `rgba(${tint},0)`);
  g.addColorStop(0.45, `rgba(${tint},${a})`);
  g.addColorStop(0.55, `rgba(${tint},${a * 1.3})`);
  g.addColorStop(1, `rgba(${tint},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

function drawCompleteHalo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  id: CelestialId,
  time: number,
  amt: number
) {
  const pulse = 1 + Math.sin(time * 2.1) * 0.05;
  const outer = Math.min(r * (1.04 + 0.04 * amt), cx * 0.995) * pulse;
  const g = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, outer);
  const tint = id === "sun" ? "255,200,90" : "180,220,255";
  g.addColorStop(0, `rgba(${tint},0)`);
  g.addColorStop(0.6, `rgba(${tint},${0.12 * amt})`);
  g.addColorStop(0.88, `rgba(${tint},${0.38 * amt})`);
  g.addColorStop(1, `rgba(${tint},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, outer, 0, Math.PI * 2);
  ctx.fill();
}

function drawRings(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  id: CelestialId,
  baby: boolean,
  opacity: number,
  time: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(id === "uranus" ? 1.0 : 0.55 + Math.sin(time * 0.3) * 0.02);
  ctx.scale(1, baby ? 0.22 : 0.3);
  // キャンバス内に収める（横方向の四角い切れを防ぐ）
  const maxR = cx * 0.99;
  const inner = Math.min(r * (baby ? 1.12 : 1.22), maxR * 0.72);
  const outer = Math.min(r * (baby ? 1.42 : 2.05), maxR);
  ctx.beginPath();
  ctx.ellipse(0, 0, outer, outer, 0, 0, Math.PI * 2);
  ctx.ellipse(0, 0, inner, inner, 0, 0, Math.PI * 2, true);
  ctx.fillStyle = baby
    ? `rgba(200,190,160,${opacity * 0.45})`
    : `rgba(230,210,170,${opacity * 0.65})`;
  ctx.fill("evenodd");

  if (!baby) {
    // カッシーニの空隙はリング帯の内側に配置
    const midIn = inner + (outer - inner) * 0.55;
    const midOut = inner + (outer - inner) * 0.68;
    ctx.beginPath();
    ctx.ellipse(0, 0, midOut, midOut, 0, 0, Math.PI * 2);
    ctx.ellipse(0, 0, midIn, midIn, 0, 0, Math.PI * 2, true);
    ctx.fillStyle = `rgba(20,15,10,${opacity * 0.55})`;
    ctx.fill("evenodd");
  }
  ctx.restore();
}

/** 基準進捗のテクスチャを取得（アンカーごとにキャッシュ） */
export async function loadSphereMapAt(
  id: CelestialId,
  anchorProgress: number
): Promise<HTMLCanvasElement> {
  const key = `${id}:${anchorProgress.toFixed(2)}`;
  const hit = mapCache.get(key);
  if (hit) return hit;
  const w = id === "earth" ? 1024 : 512;
  const h = id === "earth" ? 512 : 256;
  const procedural = createPlanetTextureCanvas(id, anchorProgress, w, h);
  mapCache.set(key, procedural);
  return procedural;
}

export async function loadSphereMap(
  id: CelestialId,
  progress: number
): Promise<HTMLCanvasElement> {
  const { aProgress } = resolveMapBlend(progress);
  return loadSphereMapAt(id, aProgress);
}

export function clearSphereMapCache() {
  mapCache.clear();
}
