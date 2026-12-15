import type { CelestialId } from "./types";
import { formationStage } from "./progress";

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

function fbm(x: number, y: number, oct = 5) {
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

function clamp(n: number, a = 0, b = 1) {
  return Math.min(b, Math.max(a, n));
}

type RGB = [number, number, number];

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function setPx(
  data: Uint8ClampedArray,
  i: number,
  rgb: RGB,
  a = 255
) {
  const o = i * 4;
  data[o] = rgb[0];
  data[o + 1] = rgb[1];
  data[o + 2] = rgb[2];
  data[o + 3] = a;
}

/** 経度緯度の等高テクスチャを procedural 生成 */
export function createPlanetTextureCanvas(
  id: CelestialId,
  progress: number,
  width = 1024,
  height = 512
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  const img = ctx.createImageData(width, height);
  const data = img.data;
  const p = clamp(progress);
  const stage = formationStage(p);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0..1
    const lat = (0.5 - v) * Math.PI; // -pi/2..pi/2
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const lon = (u - 0.5) * Math.PI * 2;
      const i = y * width + x;
      let col = colorAt(id, u, v, lon, lat, p);
      col = applyStageSurface(id, col, u, v, lat, stage);
      setPx(data, i, col);
    }
  }

  ctx.putImageData(img, 0, 0);

  const moltenBody =
    id === "sun" || id === "mercury" || id === "venus" || id === "mars";

  // 大気フェーズ: 薄いガスのベール
  if (stage === "atmosphere") {
    paintAtmosphereVeil(ctx, width, height, id);
  }
  // 海フェーズ: 水惑星は反射の筋（溶岩天体には描かない）
  if (stage === "ocean" && !moltenBody) {
    paintOceanSheenOverlay(ctx, width, height, id);
  }
  // 完成体: ハイライトのきらめき
  if (stage === "complete") {
    paintCompleteSparkles(ctx, width, height, id);
  }

  return canvas;
}

/** ゴツゴツした灰色の岩（全天体共通の第1段階） */
function rockColor(u: number, v: number): RGB {
  const base = fbm(u * 9, v * 9, 5);
  const grain = fbm(u * 26 + 5, v * 24, 3);
  const crater = fbm(u * 16 + 2, v * 15, 3);
  let c = mix([60, 58, 56], [128, 122, 114], base * 0.7 + grain * 0.3);
  // クレーター（暗い窪み＋明るい縁）
  if (crater > 0.66) {
    c = mix(c, [34, 32, 30], 0.6);
  } else if (crater > 0.58) {
    c = mix(c, [168, 160, 150], 0.3);
  }
  return c;
}

/**
 * 溶岩・コア覚醒（第3段階の主役）。
 * 暗い地殻に、割れ目からオレンジの溶岩が覗く網目。
 */
function moltenColor(u: number, v: number, intensity: number): RGB {
  const n = fbm(u * 6, v * 6, 5);
  const n2 = fbm(u * 13 + 7, v * 13, 3);
  const ridge = Math.abs(2 * (n * 0.7 + n2 * 0.3) - 1);
  const crack = Math.pow(clamp(1 - ridge * 1.35), 2.2);
  const crust: RGB = [46, 26, 20];
  const lava: RGB = [255, 130, 28];
  const hot: RGB = [255, 232, 150];
  let c = mix(crust, lava, clamp(crack * 1.2) * intensity);
  c = mix(c, hot, clamp(crack * crack * 1.4) * intensity);
  return c;
}

/** 4段階で表面色をはっきり切り替える（太陽含む全天体） */
function applyStageSurface(
  id: CelestialId,
  col: RGB,
  u: number,
  v: number,
  lat: number,
  stage: ReturnType<typeof formationStage>
): RGB {
  void lat;
  const isGiant =
    id === "jupiter" || id === "saturn" || id === "uranus" || id === "neptune";
  // 溶岩・コア覚醒フェーズを持つ岩石質（太陽・水星・金星・火星）
  const moltenBody =
    id === "sun" || id === "mercury" || id === "venus" || id === "mars";

  switch (stage) {
    case "rock":
      // すべて灰色のゴツゴツした岩塊から始まる
      return rockColor(u, v);

    case "atmosphere": {
      // まだ岩だが、表面がほのかに色づき、上空にモヤ（グローは描画側）
      const rock = rockColor(u, v);
      const warm: RGB =
        id === "sun" || id === "venus" || id === "mars"
          ? [150, 96, 60]
          : id === "uranus" || id === "neptune"
            ? [90, 130, 150]
            : [96, 120, 150];
      let c = mix(rock, warm, 0.35);
      // わずかに本来の色が滲む
      c = mix(c, col, 0.12);
      return c;
    }

    case "ocean": {
      if (id === "earth") return col; // 地球は海を earthColor で
      if (moltenBody) {
        // 溶岩コアが覚醒（暗い地殻＋光る割れ目）
        const molten = moltenColor(u, v, id === "sun" ? 1 : 0.85);
        return mix(molten, col, 0.12);
      }
      if (isGiant) {
        // ガス／氷惑星は本来の縞模様が立ち上がる
        return mix(rockColor(u, v), col, 0.7);
      }
      return col;
    }

    case "complete":
      // 完成体は本来の姿（太陽は燃える球、地球は青い惑星…）
      return col;
  }
}

function paintAtmosphereVeil(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  id: CelestialId
) {
  const tint =
    id === "venus"
      ? "rgba(255,210,120,0.18)"
      : id === "mars"
        ? "rgba(255,140,80,0.16)"
        : id === "uranus" || id === "neptune"
          ? "rgba(120,200,230,0.2)"
          : "rgba(150,190,255,0.2)";
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, tint);
  g.addColorStop(0.5, "rgba(255,255,255,0.04)");
  g.addColorStop(1, tint);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function paintOceanSheenOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  id: CelestialId
) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const y = hash(i * 5.5 + id.length) * h;
    const a =
      id === "earth" || id === "neptune" || id === "uranus" ? 0.14 : 0.1;
    const band = ctx.createLinearGradient(0, y - 8, 0, y + 8);
    band.addColorStop(0, "rgba(180,220,255,0)");
    band.addColorStop(0.5, `rgba(200,230,255,${a})`);
    band.addColorStop(1, "rgba(180,220,255,0)");
    ctx.fillStyle = band;
    ctx.fillRect(0, y - 10, w, 20);
  }
  ctx.restore();
}

function paintCompleteSparkles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  id: CelestialId
) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const n = id === "earth" || id === "sun" ? 28 : 16;
  for (let i = 0; i < n; i++) {
    const x = hash(i * 2.7 + 1) * w;
    const y = hash(i * 4.1 + 3) * h;
    const r = 1 + hash(i * 1.3) * 2.2;
    ctx.fillStyle = `rgba(255,245,210,${0.25 + hash(i) * 0.35})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function colorAt(
  id: CelestialId,
  u: number,
  v: number,
  lon: number,
  lat: number,
  progress: number
): RGB {
  switch (id) {
    case "sun":
      return sunColor(u, v, progress);
    case "mercury":
      return mercuryColor(u, v);
    case "venus":
      return venusColor(u, v);
    case "earth":
      return earthColor(u, v, lon, lat, progress);
    case "mars":
      return marsColor(u, v, lat, progress);
    case "jupiter":
      return jupiterColor(u, v);
    case "saturn":
      return saturnColor(u, v);
    case "uranus":
      return uranusColor(u, v);
    case "neptune":
      return neptuneColor(u, v);
    default:
      return [120, 120, 120];
  }
}

function sunColor(u: number, v: number, progress: number): RGB {
  const n = fbm(u * 10, v * 10, 6);
  const n2 = fbm(u * 22 + 3, v * 22, 5);
  const n3 = fbm(u * 40 + 1, v * 36, 3);
  const limb = Math.pow(Math.sin(v * Math.PI), 0.45);
  let hot = 0.42 + n * 0.38 + n2 * 0.22 + n3 * 0.1;
  hot *= 0.55 + limb * 0.55;
  // 黒点
  const spot = fbm(u * 5 + 10, v * 5, 3);
  if (spot > 0.74 && progress < 0.9) {
    hot *= 0.42;
  }
  const core: RGB = [255, 252, 230];
  const mid: RGB = [255, 175, 45];
  const edge: RGB = [230, 85, 15];
  const c1 = mix(edge, mid, clamp(hot));
  return mix(c1, core, clamp(hot * hot * 1.05));
}

function mercuryColor(u: number, v: number): RGB {
  const n = fbm(u * 10, v * 10, 5);
  const crater = fbm(u * 22, v * 22, 3);
  let c = mix([70, 66, 62], [160, 150, 140], n);
  if (crater > 0.68) {
    c = mix(c, [40, 38, 36], 0.55);
  } else if (crater > 0.58) {
    c = mix(c, [190, 185, 175], 0.25);
  }
  return c;
}

function venusColor(u: number, v: number): RGB {
  const swirl = Math.sin(u * Math.PI * 6 + fbm(u * 3, v * 4, 3) * 4);
  const band = 0.5 + 0.5 * Math.sin(v * Math.PI * 3 + swirl);
  const n = fbm(u * 5, v * 3, 4);
  return mix([210, 160, 70], [255, 235, 180], band * 0.6 + n * 0.4);
}

function earthColor(
  u: number,
  v: number,
  lon: number,
  lat: number,
  progress: number
): RGB {
  const stage = formationStage(progress);
  const oceanAmt =
    stage === "ocean"
      ? clamp((progress - 0.6) / 0.3) * 0.85 + 0.15
      : stage === "complete"
        ? 1
        : 0;
  const cloudAmt =
    stage === "ocean"
      ? 0.35 + clamp((progress - 0.6) / 0.3) * 0.35
      : stage === "complete"
        ? 1
        : stage === "atmosphere"
          ? 0.12
          : 0;
  const lifeAmt = stage === "complete" ? 1 : 0;

  // 大陸らしい塊（複数の大陸シード）
  const continent =
    softBlob(lon, lat, -0.35, 0.25, 1.15, 0.85) * 0.9 +
    softBlob(lon, lat, 0.55, 0.1, 0.95, 0.7) * 0.75 +
    softBlob(lon, lat, 2.1, -0.45, 0.7, 0.55) * 0.7 +
    softBlob(lon, lat, -1.6, -0.55, 0.65, 0.5) * 0.55 +
    softBlob(lon, lat, 1.3, 0.55, 0.55, 0.45) * 0.5;
  const detail = fbm(u * 14, v * 12, 6);
  const coast = fbm(u * 28 + 4, v * 22, 4);
  const landMask = continent * 0.72 + detail * 0.22 + coast * 0.08;
  const isLand = landMask > 0.48;

  let base: RGB;
  if (isLand) {
    const height = clamp((landMask - 0.48) * 2.4);
    const desert = clamp(Math.abs(lat) * 0.35 + fbm(u * 8, v * 6, 3) * 0.5);
    const forest: RGB = [34, 118, 62];
    const grass: RGB = [72, 140, 58];
    const soil: RGB = [118, 92, 52];
    const rock: RGB = [145, 130, 105];
    const snow: RGB = [235, 240, 248];
    let land = mix(soil, grass, clamp(0.35 + height));
    land = mix(land, forest, clamp((1 - desert) * lifeAmt * 0.75));
    land = mix(land, rock, clamp(height - 0.55));
    if (landMask < 0.56 && oceanAmt > 0.1) {
      land = mix(land, [210, 195, 140], 0.35);
    }
    if (Math.abs(lat) > 1.05 && oceanAmt > 0.2) {
      land = mix(land, snow, clamp((Math.abs(lat) - 1.05) * 3.5));
    }
    if (stage === "atmosphere") {
      land = mix(land, [150, 120, 90], 0.35);
    }
    base = land;
  } else if (oceanAmt < 0.05) {
    base =
      stage === "atmosphere"
        ? mix([48, 55, 72], [90, 100, 120], detail)
        : mix([55, 50, 58], [95, 88, 92], detail);
  } else {
    const deep: RGB = [8, 28, 95];
    const mid: RGB = [18, 75, 155];
    const shallow: RGB = [45, 145, 195];
    const depth = clamp(0.25 + (0.48 - landMask) * 1.6 + detail * 0.2);
    base = mix(shallow, mid, clamp(depth));
    base = mix(base, deep, clamp(depth - 0.35));
    base = mix(base, [55, 165, 210], (1 - Math.abs(lat) / 1.4) * 0.18 * oceanAmt);
  }

  if (Math.abs(lat) > 1.12 && oceanAmt > 0.15) {
    base = mix(
      base,
      [242, 248, 255],
      0.55 * Math.max(oceanAmt, 0.25) + clamp((Math.abs(lat) - 1.12) * 2.5) * 0.45
    );
  }

  if (cloudAmt > 0.04) {
    const swirl =
      fbm(u * 11 + Math.sin(lon * 3) * 0.4, v * 7 + 3, 5) * 0.7 +
      fbm(u * 22, v * 14, 3) * 0.3;
    if (swirl > 0.58) {
      const soft = clamp((swirl - 0.58) * 2.8) * cloudAmt;
      base = mix(base, [250, 252, 255], soft * 0.85);
    }
  }

  if (lifeAmt > 0.2 && isLand) {
    const spark = fbm(u * 40, v * 36, 2);
    if (spark > 0.78) {
      base = mix(base, [255, 240, 180], (spark - 0.78) * 1.4 * lifeAmt * 0.35);
    }
  }

  return base;
}

/** 緯度経度上の楕円ブロブ（大陸の種） */
function softBlob(
  lon: number,
  lat: number,
  lon0: number,
  lat0: number,
  sx: number,
  sy: number
) {
  let dLon = lon - lon0;
  while (dLon > Math.PI) dLon -= Math.PI * 2;
  while (dLon < -Math.PI) dLon += Math.PI * 2;
  const nx = dLon * sx;
  const ny = (lat - lat0) * sy;
  return Math.exp(-(nx * nx + ny * ny));
}

function marsColor(
  u: number,
  v: number,
  lat: number,
  progress: number
): RGB {
  const n = fbm(u * 8, v * 8, 5);
  const dust = fbm(u * 14, v * 10, 3);
  let c = mix([90, 35, 25], [210, 110, 70], n);
  c = mix(c, [160, 70, 40], dust * 0.35);
  // 峡谷
  if (Math.abs(v - 0.55) < 0.03 + n * 0.02) {
    c = mix(c, [60, 25, 15], 0.45);
  }
  // 極冠
  const cap = clamp(progress);
  if (Math.abs(lat) > 1.2 - cap * 0.08) {
    c = mix(c, [235, 225, 215], 0.75);
  }
  return c;
}

function jupiterColor(u: number, v: number): RGB {
  const band = Math.sin(v * Math.PI * 12 + fbm(u * 2, v * 8, 3) * 2.5);
  const n = fbm(u * 6, v * 14, 4);
  let c = mix([210, 170, 120], [150, 95, 55], (band + 1) * 0.5);
  c = mix(c, [240, 220, 190], n * 0.25);
  // 大赤斑（南半球寄り）
  const dx = u - 0.68;
  const dy = v - 0.62;
  const spot = 1 - Math.sqrt(dx * dx * 18 + dy * dy * 40);
  if (spot > 0) {
    c = mix(c, [190, 70, 45], clamp(spot) * 0.85);
  }
  return c;
}

function saturnColor(u: number, v: number): RGB {
  const band = Math.sin(v * Math.PI * 10 + fbm(u * 2, v * 6, 3) * 1.8);
  const n = fbm(u * 5, v * 10, 3);
  return mix(
    mix([230, 210, 160], [190, 165, 110], (band + 1) * 0.5),
    [245, 235, 200],
    n * 0.2
  );
}

function uranusColor(u: number, v: number): RGB {
  const n = fbm(u * 4, v * 6, 3);
  const band = 0.5 + 0.5 * Math.sin(v * Math.PI * 4 + n);
  return mix([90, 190, 200], [170, 235, 240], band * 0.7 + n * 0.3);
}

function neptuneColor(u: number, v: number): RGB {
  const n = fbm(u * 5, v * 7, 4);
  const wind = Math.sin(u * Math.PI * 8 + v * 4 + n * 3);
  let c = mix([20, 50, 140], [70, 130, 210], 0.45 + n * 0.4);
  c = mix(c, [100, 160, 230], (wind + 1) * 0.12);
  const dx = u - 0.58;
  const dy = v - 0.45;
  const spot = 1 - Math.sqrt(dx * dx * 22 + dy * dy * 35);
  if (spot > 0) {
    c = mix(c, [10, 20, 70], clamp(spot) * 0.7);
  }
  return c;
}

/** 土星リング用の1Dテクスチャ */
export function createRingTextureCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 8;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const g = ctx.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.12, "rgba(210,190,150,0.15)");
  g.addColorStop(0.28, "rgba(230,210,170,0.85)");
  g.addColorStop(0.42, "rgba(40,30,20,0.9)");
  g.addColorStop(0.48, "rgba(220,200,160,0.8)");
  g.addColorStop(0.62, "rgba(200,180,140,0.7)");
  g.addColorStop(0.78, "rgba(230,215,180,0.55)");
  g.addColorStop(0.92, "rgba(180,160,120,0.25)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 8);
  return canvas;
}
