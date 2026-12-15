import type { CelestialId } from "./types";
import { CELESTIAL_DEFS } from "./types";
import { formationStage } from "./progress";

export interface CelestialRenderOpts {
  id: CelestialId;
  progress: number;
  /** CSS ピクセル直径 */
  size: number;
  dimmed?: boolean;
  active?: boolean;
  living?: boolean;
  /** アニメ時刻（秒） */
  time?: number;
  dpr?: number;
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

function hash(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function noise2(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const a = hash(i * 19.1 + j * 7.3);
  const b = hash((i + 1) * 19.1 + j * 7.3);
  const c = hash(i * 19.1 + (j + 1) * 7.3);
  const d = hash((i + 1) * 19.1 + (j + 1) * 7.3);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

function fbm(x: number, y: number, oct = 4) {
  let v = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    v += a * noise2(x * f, y * f);
    a *= 0.5;
    f *= 2;
  }
  return v;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function rgb(r: number, g: number, b: number, a = 1) {
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}

function crustOpenness(progress: number) {
  if (progress >= 0.9) return 0;
  if (progress < 0.08) return 0.72;
  return Math.max(0, 0.72 - progress * 0.8);
}

/** 球体クリップ内に表面テクスチャを描く */
function paintSurface(
  ctx: CanvasRenderingContext2D,
  id: CelestialId,
  cx: number,
  cy: number,
  r: number,
  progress: number,
  time: number
) {
  const pal = CELESTIAL_DEFS[id].palette;
  const stage = formationStage(progress);
  // 段階の境界で切り替わらず、進捗に応じて徐々に増える
  const ocean = clamp01((progress - 0.55) / 0.3);
  const atmo = clamp01((progress - 0.2) / 0.25);
  const core = hexToRgb(pal.core);
  const mantle = hexToRgb(pal.mantle);
  const crust = hexToRgb(pal.crust);
  const oceanC = hexToRgb(pal.ocean);
  const atmoC = hexToRgb(pal.atmosphere);
  const hi = hexToRgb(pal.highlight);

  // ベース塗り
  const base = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  if (id === "sun") {
    base.addColorStop(0, rgb(255, 250, 220));
    base.addColorStop(0.35, rgb(255, 200, 70));
    base.addColorStop(0.75, rgb(255, 140, 30));
    base.addColorStop(1, rgb(180, 70, 10));
  } else {
    base.addColorStop(0, rgb(...mixRgb(hi, mantle, 0.35)));
    base.addColorStop(0.55, rgb(...mantle));
    base.addColorStop(1, rgb(...core));
  }
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // 溶融下地（序盤）
  const molten = Math.max(0, 0.9 - progress * 1.15);
  if (molten > 0.02 && id !== "sun") {
    const m = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    m.addColorStop(0, `rgba(255,230,140,${0.55 * molten})`);
    m.addColorStop(0.45, `rgba(255,100,30,${0.45 * molten})`);
    m.addColorStop(1, `rgba(40,10,0,${0.2 * molten})`);
    ctx.fillStyle = m;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (id === "sun") {
    paintSun(ctx, cx, cy, r, progress, time);
  } else if (id === "jupiter" || id === "saturn") {
    paintGasGiant(ctx, cx, cy, r, id, progress, time);
  } else if (id === "uranus" || id === "neptune") {
    paintIceGiant(ctx, cx, cy, r, id, progress, time);
  } else if (id === "venus") {
    paintVenus(ctx, cx, cy, r, progress, time);
  } else if (id === "earth") {
    paintEarth(ctx, cx, cy, r, ocean, atmo, time);
  } else if (id === "mars") {
    paintMars(ctx, cx, cy, r, progress, time);
  } else {
    paintRocky(ctx, cx, cy, r, crust, mantle, core, progress, time);
  }

  // 共通: 夜側シェーディング
  if (id !== "sun") {
    const shade = ctx.createRadialGradient(
      cx + r * 0.35,
      cy + r * 0.4,
      r * 0.1,
      cx,
      cy,
      r * 1.05
    );
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(0.55, "rgba(0,0,0,0.08)");
    shade.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 大気リム
  if (id !== "sun" && (atmo > 0.05 || id === "venus")) {
    const a = id === "venus" ? Math.max(atmo, 0.55) : atmo;
    const rim = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r);
    rim.addColorStop(0, "rgba(255,255,255,0)");
    rim.addColorStop(0.7, `rgba(${atmoC[0]},${atmoC[1]},${atmoC[2]},${0.08 * a})`);
    rim.addColorStop(1, `rgba(${hi[0]},${hi[1]},${hi[2]},${0.45 * a})`);
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 作りかけの欠けマスク（溶融が覗く）
  const open = crustOpenness(progress);
  if (open > 0.02 && id !== "sun") {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
    ctx.clip();
    // 欠損パッチを暗い＋溶融で描く
    for (let i = 0; i < 5; i++) {
      const ang = hash(i * 13.7 + id.length) * Math.PI * 2;
      const dist = r * (0.35 + hash(i * 9.1) * 0.55);
      const pr = r * (0.18 + open * 0.28) * (0.7 + hash(i * 3.3) * 0.6);
      const px = cx + Math.cos(ang) * dist;
      const py = cy + Math.sin(ang) * dist;
      const hole = ctx.createRadialGradient(px, py, 0, px, py, pr);
      hole.addColorStop(0, `rgba(255,160,40,${0.55 * open})`);
      hole.addColorStop(0.45, `rgba(120,30,10,${0.5 * open})`);
      hole.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    // ひび割れ
    ctx.strokeStyle = `rgba(255,220,160,${0.25 + open * 0.35})`;
    ctx.lineWidth = Math.max(1, r * 0.015);
    ctx.setLineDash([r * 0.04, r * 0.03]);
    for (let i = 0; i < 3; i++) {
      const a0 = hash(i * 4.2) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (0.55 + i * 0.12), a0, a0 + 1.2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  void stage;
  void oceanC;
}

function paintSun(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  progress: number,
  time: number
) {
  // 粒状斑
  for (let i = 0; i < 90; i++) {
    const a = hash(i * 2.1) * Math.PI * 2 + time * 0.15;
    const d = Math.sqrt(hash(i * 5.5)) * r * 0.92;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const gr = r * (0.04 + hash(i * 8.2) * 0.07);
    const g = ctx.createRadialGradient(x, y, 0, x, y, gr);
    const bright = 0.15 + hash(i) * 0.35;
    g.addColorStop(0, `rgba(255,255,220,${bright})`);
    g.addColorStop(1, "rgba(255,140,40,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, gr, 0, Math.PI * 2);
    ctx.fill();
  }
  // 黒点（進捗で減る）
  const spots = Math.floor((1 - progress) * 4) + 1;
  for (let i = 0; i < spots; i++) {
    const a = hash(i * 11.3 + 2) * Math.PI * 2;
    const d = r * (0.25 + hash(i * 7) * 0.4);
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const sr = r * (0.05 + hash(i * 3) * 0.06);
    ctx.fillStyle = "rgba(60,20,0,0.45)";
    ctx.beginPath();
    ctx.arc(x, y, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(120,40,0,0.35)";
    ctx.beginPath();
    ctx.arc(x, y, sr * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // ハイライト
  const hi = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, 0, cx, cy, r);
  hi.addColorStop(0, "rgba(255,255,255,0.55)");
  hi.addColorStop(0.25, "rgba(255,240,180,0.2)");
  hi.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function paintRocky(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  crust: [number, number, number],
  mantle: [number, number, number],
  core: [number, number, number],
  progress: number,
  time: number
) {
  // ノイズ地形
  const steps = Math.max(24, Math.floor(r / 2));
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const u = (i + 0.5) / steps;
      const v = (j + 0.5) / steps;
      const dx = (u - 0.5) * 2;
      const dy = (v - 0.5) * 2;
      if (dx * dx + dy * dy > 0.98) continue;
      const n = fbm(u * 6 + time * 0.02, v * 6, 3);
      const col = mixRgb(core, mixRgb(mantle, crust, n), 0.5 + n * 0.5);
      ctx.fillStyle = rgb(col[0], col[1], col[2], 0.35);
      const px = cx + dx * r;
      const py = cy + dy * r;
      ctx.fillRect(px - r / steps, py - r / steps, (2 * r) / steps + 0.5, (2 * r) / steps + 0.5);
    }
  }
  // クレーター
  const craterN = 6 + Math.floor(progress * 8);
  for (let i = 0; i < craterN; i++) {
    const a = hash(i * 17.7) * Math.PI * 2;
    const d = Math.sqrt(hash(i * 4.4)) * r * 0.78;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const cr = r * (0.04 + hash(i * 2.2) * 0.09);
    ctx.beginPath();
    ctx.arc(x, y, cr, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - cr * 0.15, y - cr * 0.15, cr * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = rgb(...mixRgb(mantle, crust, 0.4), 0.45);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, cr, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = Math.max(0.5, cr * 0.08);
    ctx.stroke();
  }
}

function paintEarth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  ocean: number,
  atmo: number,
  time: number
) {
  // 海
  const sea = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.1, cx, cy, r);
  sea.addColorStop(0, `rgba(70,140,210,${0.35 + ocean * 0.5})`);
  sea.addColorStop(0.6, `rgba(30,90,170,${0.45 + ocean * 0.4})`);
  sea.addColorStop(1, `rgba(10,40,90,${0.5 + ocean * 0.3})`);
  ctx.fillStyle = sea;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // 大陸ブロブ
  const landAlpha = 0.35 + ocean * 0.5;
  const blobs = [
    [-0.25, -0.1, 0.38, 0.28],
    [0.28, 0.05, 0.3, 0.36],
    [-0.05, 0.35, 0.34, 0.22],
    [0.15, -0.35, 0.22, 0.18],
  ];
  for (const [ux, uy, sx, sy] of blobs) {
    const g = ctx.createRadialGradient(
      cx + ux * r,
      cy + uy * r,
      0,
      cx + ux * r,
      cy + uy * r,
      r * Math.max(sx, sy)
    );
    g.addColorStop(0, `rgba(60,140,80,${landAlpha})`);
    g.addColorStop(0.55, `rgba(90,120,55,${landAlpha * 0.85})`);
    g.addColorStop(1, "rgba(40,80,40,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx + ux * r, cy + uy * r, r * sx, r * sy, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 雲
  if (atmo > 0.05) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    for (let i = 0; i < 10; i++) {
      const a = hash(i * 6.6) * Math.PI * 2 + time * 0.08;
      const d = hash(i * 3.1) * r * 0.7;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d * 0.7;
      const wr = r * (0.12 + hash(i) * 0.16);
      const cg = ctx.createRadialGradient(x, y, 0, x, y, wr);
      cg.addColorStop(0, `rgba(255,255,255,${0.35 * atmo})`);
      cg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(x, y, wr, wr * 0.45, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function paintMars(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  progress: number,
  time: number
) {
  paintRocky(
    ctx,
    cx,
    cy,
    r,
    [212, 120, 74],
    [196, 92, 58],
    [120, 50, 36],
    progress,
    time
  );
  // 極冠
  const cap = Math.max(0.2, progress);
  ctx.fillStyle = `rgba(245,235,225,${0.35 + cap * 0.4})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.72, r * 0.38, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  // 峡谷っぽい影
  ctx.strokeStyle = "rgba(80,20,10,0.35)";
  ctx.lineWidth = Math.max(1, r * 0.03);
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.4, cy + r * 0.05);
  ctx.quadraticCurveTo(cx, cy + r * 0.15, cx + r * 0.35, cy - r * 0.05);
  ctx.stroke();
}

function paintVenus(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  progress: number,
  time: number
) {
  const base = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.25, r * 0.1, cx, cy, r);
  base.addColorStop(0, "rgba(255,240,200,0.95)");
  base.addColorStop(0.5, "rgba(230,190,110,0.95)");
  base.addColorStop(1, "rgba(160,110,50,0.95)");
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 14; i++) {
    const y = cy - r + (i / 14) * r * 2;
    const amp = r * (0.04 + (i % 3) * 0.02);
    ctx.beginPath();
    ctx.moveTo(cx - r, y);
    for (let x = cx - r; x <= cx + r; x += 4) {
      const n = fbm((x + time * 30) * 0.02, i * 0.4, 2);
      ctx.lineTo(x, y + Math.sin(x * 0.05 + time + i) * amp + n * amp);
    }
    ctx.strokeStyle = `rgba(255,245,210,${0.08 + (i % 2) * 0.1})`;
    ctx.lineWidth = Math.max(1.5, r * 0.04);
    ctx.stroke();
  }
  ctx.restore();
  void progress;
}

function paintGasGiant(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  id: CelestialId,
  progress: number,
  time: number
) {
  const warm = id === "jupiter";
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const bands = 14;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    const y0 = cy - r + t * r * 2;
    const h = (r * 2) / bands;
    const n = fbm(i * 0.7 + time * 0.05, 2.2, 2);
    const light = warm
      ? mixRgb([232, 196, 154], [184, 120, 72], (i % 2) * 0.55 + n * 0.2)
      : mixRgb([245, 236, 208], [200, 184, 120], (i % 2) * 0.45 + n * 0.15);
    ctx.fillStyle = rgb(...light, 0.85);
    ctx.fillRect(cx - r, y0 - 1, r * 2, h + 2);
    // うねり
    ctx.beginPath();
    ctx.moveTo(cx - r, y0 + h * 0.5);
    for (let x = cx - r; x <= cx + r; x += 3) {
      const wiggle = Math.sin(x * 0.04 + i + time * 0.4) * r * 0.02;
      ctx.lineTo(x, y0 + h * 0.5 + wiggle);
    }
    ctx.strokeStyle = `rgba(255,255,255,${0.06 + (i % 2) * 0.06})`;
    ctx.lineWidth = Math.max(1, r * 0.02);
    ctx.stroke();
  }

  if (warm) {
    // Great Red Spot
    const sx = cx + r * 0.35;
    const sy = cy + r * 0.22;
    const spot = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 0.22);
    spot.addColorStop(0, `rgba(210,90,60,${0.55 + progress * 0.35})`);
    spot.addColorStop(0.55, `rgba(180,70,45,${0.4})`);
    spot.addColorStop(1, "rgba(180,70,45,0)");
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * 0.2, r * 0.12, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function paintIceGiant(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  id: CelestialId,
  progress: number,
  time: number
) {
  const deep = id === "neptune";
  const base = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.1, cx, cy, r);
  if (deep) {
    base.addColorStop(0, "rgba(90,140,220,0.95)");
    base.addColorStop(0.55, "rgba(40,80,170,0.95)");
    base.addColorStop(1, "rgba(15,35,100,0.95)");
  } else {
    base.addColorStop(0, "rgba(180,235,240,0.95)");
    base.addColorStop(0.55, "rgba(110,200,210,0.95)");
    base.addColorStop(1, "rgba(50,130,150,0.95)");
  }
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 8; i++) {
    const y = cy - r * 0.7 + i * r * 0.2;
    ctx.beginPath();
    ctx.moveTo(cx - r, y);
    for (let x = cx - r; x <= cx + r; x += 4) {
      ctx.lineTo(
        x,
        y + Math.sin(x * 0.035 + time * 0.6 + i) * r * 0.025
      );
    }
    ctx.strokeStyle = deep
      ? `rgba(160,200,255,${0.08 + (i % 2) * 0.08})`
      : `rgba(255,255,255,${0.1 + (i % 2) * 0.08})`;
    ctx.lineWidth = Math.max(1.5, r * 0.035);
    ctx.stroke();
  }
  if (deep) {
    const sx = cx + r * 0.2;
    const sy = cy - r * 0.05;
    const spot = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 0.18);
    spot.addColorStop(0, `rgba(10,20,60,${0.45 + progress * 0.3})`);
    spot.addColorStop(1, "rgba(10,20,60,0)");
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * 0.16, r * 0.1, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function paintRings(
  ctx: CanvasRenderingContext2D,
  id: CelestialId,
  cx: number,
  cy: number,
  r: number,
  progress: number
) {
  if (id !== "saturn" && id !== "uranus") return;
  const stage = formationStage(progress);
  if (stage === "rock" || stage === "atmosphere") return;
  const baby = stage === "ocean";
  const alpha = baby ? 0.35 : 0.2 + progress * 0.7;
  const tilt = id === "uranus" ? 1.15 : 0.28;
  const rx = r * (id === "saturn" ? (baby ? 1.35 : 1.85) : baby ? 1.25 : 1.55);
  const ry = r * (id === "saturn" ? (baby ? 0.28 : 0.42) : baby ? 0.18 : 0.28);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  const bands =
    id === "saturn"
      ? [
          [1.05, 1.25, 0.35],
          [1.28, 1.45, 0.55],
          [1.48, 1.72, 0.4],
          [1.75, 1.9, 0.22],
        ]
      : [
          [1.15, 1.28, 0.25],
          [1.32, 1.42, 0.18],
        ];
  for (const [a, b, op] of bands) {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * ((a + b) / 2), ry * ((a + b) / 2), 0, 0, Math.PI * 2);
    ctx.strokeStyle =
      id === "saturn"
        ? `rgba(230,210,170,${alpha * op})`
        : `rgba(180,220,230,${alpha * op})`;
    ctx.lineWidth = r * (b - a) * 0.9;
    ctx.stroke();
  }
  // 環の隙間（カシニ風）
  if (id === "saturn") {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.36, ry * 1.36, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(8,12,28,${0.55 * alpha})`;
    ctx.lineWidth = Math.max(1.5, r * 0.04);
    ctx.stroke();
  }
  ctx.restore();
}

function paintCorona(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  progress: number,
  time: number,
  active: boolean
) {
  const stage = formationStage(progress);
  if (stage === "rock") {
    // 岩石段階: 薄い赤熱の芯だけ
    const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.15);
    glow.addColorStop(0, "rgba(180,60,20,0.35)");
    glow.addColorStop(1, "rgba(80,20,5,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const strength =
    (stage === "atmosphere"
      ? 0.28
      : stage === "ocean"
        ? 0.55
        : 0.75 + progress * 0.2) + (active ? 0.12 : 0);
  if (stage !== "atmosphere") {
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + time * 0.12;
      const len = r * (0.35 + hash(i * 3.3) * 0.55 + Math.sin(time * 2 + i) * 0.08);
      const x2 = cx + Math.cos(ang) * (r + len);
      const y2 = cy + Math.sin(ang) * (r + len);
      const g = ctx.createLinearGradient(cx, cy, x2, y2);
      g.addColorStop(0, `rgba(255,220,120,${0.35 * strength})`);
      g.addColorStop(1, "rgba(255,140,40,0)");
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r * 0.85, cy + Math.sin(ang) * r * 0.85);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
  const glow = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 2.1);
  glow.addColorStop(0, `rgba(255,200,80,${0.22 * strength})`);
  glow.addColorStop(0.45, `rgba(255,140,40,${0.1 * strength})`);
  glow.addColorStop(1, "rgba(255,100,20,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
  ctx.fill();
}

function paintDust(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  progress: number,
  time: number
) {
  // 岩石段階だけ塵の環
  if (formationStage(progress) !== "rock") return;
  const strength = Math.max(0.2, 1 - progress / 0.3);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(time * 0.25);
  ctx.strokeStyle = `rgba(255,230,180,${0.2 * strength})`;
  ctx.lineWidth = Math.max(0.8, r * 0.02);
  ctx.setLineDash([r * 0.06, r * 0.08]);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.25, r * 0.38, -0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.1, r * 0.3, 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 24; i++) {
    const a = hash(i * 9.1) * Math.PI * 2;
    const d = r * (0.9 + hash(i * 2.4) * 0.55);
    ctx.fillStyle = `rgba(255,220,160,${(0.15 + hash(i) * 0.35) * strength})`;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d * 0.35, 1 + hash(i * 3) * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function paintBuildArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  progress: number,
  time: number
) {
  if (progress >= 0.9) return;
  const sweep = Math.max(0.2, progress) * Math.PI * 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.12, -Math.PI / 2 + time * 0.4, -Math.PI / 2 + time * 0.4 + sweep);
  ctx.strokeStyle = `rgba(170,210,255,${0.45 + Math.sin(time * 3) * 0.2})`;
  ctx.lineWidth = Math.max(1.5, r * 0.04);
  ctx.lineCap = "round";
  ctx.stroke();
}

/**
 * Canvas に高精細な天体を描画する。
 */
export function renderCelestial(
  canvas: HTMLCanvasElement,
  opts: CelestialRenderOpts
) {
  const {
    id,
    progress,
    size,
    dimmed = false,
    active = false,
    living = false,
    time = 0,
  } = opts;
  const dpr = opts.dpr ?? Math.min(window.devicePixelRatio || 1, 2);
  const css = Math.max(8, size);
  const w = Math.ceil(css * dpr);
  if (canvas.width !== w || canvas.height !== w) {
    canvas.width = w;
    canvas.height = w;
  }
  canvas.style.width = `${css}px`;
  canvas.style.height = `${css}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, w);
  ctx.scale(dpr, dpr);

  const cx = css / 2;
  const cy = css / 2;
  // 環・コロナ用に内側半径を小さく
  const hasRing = id === "saturn" || id === "uranus";
  const bodyR = css * (hasRing ? 0.28 : id === "sun" ? 0.32 : 0.36);

  ctx.save();
  if (dimmed) {
    // CSS filter は使わない（iOS で四角くなる）。描画後に灰化
    ctx.globalAlpha = 0.55;
  }

  if (id === "sun") {
    paintCorona(ctx, cx, cy, bodyR, progress, time, active || living);
  }

  // 環は後ろ半分
  if (hasRing) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, css, cy);
    ctx.clip();
    paintRings(ctx, id, cx, cy, bodyR, progress);
    ctx.restore();
  }

  paintDust(ctx, cx, cy, bodyR, progress, time);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, bodyR, 0, Math.PI * 2);
  ctx.clip();
  paintSurface(ctx, id, cx, cy, bodyR, progress, time);
  if (dimmed) {
    ctx.fillStyle = "rgba(50, 58, 78, 0.58)";
    ctx.fillRect(cx - bodyR, cy - bodyR, bodyR * 2, bodyR * 2);
  }
  ctx.restore();

  // リムライト
  ctx.beginPath();
  ctx.arc(cx, cy, bodyR, 0, Math.PI * 2);
  ctx.strokeStyle =
    id === "sun"
      ? "rgba(255,240,180,0.55)"
      : "rgba(255,255,255,0.22)";
  ctx.lineWidth = Math.max(1, bodyR * 0.03);
  ctx.stroke();

  // 環の前半分
  if (hasRing) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, cy, css, css - cy);
    ctx.clip();
    paintRings(ctx, id, cx, cy, bodyR, progress);
    ctx.restore();
  }

  if ((active || living) && progress < 0.9) {
    paintBuildArc(ctx, cx, cy, bodyR, progress, time);
  }

  ctx.restore();
}
