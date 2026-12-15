import confetti from "canvas-confetti";

const COSMOS_COLORS = [
  "#ffb703",
  "#ffd60a",
  "#00b4d8",
  "#90e0ef",
  "#fb8500",
  "#ffffff",
  "#caf0f8",
];

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    return new Ctx();
  } catch {
    return null;
  }
}

function tone(
  ctx: AudioContext,
  freq: number,
  start: number,
  dur: number,
  vol = 0.18,
  type: OscillatorType = "triangle"
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.start(start);
  osc.stop(start + dur + 0.04);
}

/** ゲージが進むときの短いティック */
export function playProgressTick(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime;
    tone(ctx, 880, t0, 0.06, 0.08, "sine");
    window.setTimeout(() => void ctx.close(), 200);
  } catch {
    /* ignore */
  }
}

/** ゲージ完了の小クラップ */
export function playGaugeCompleteChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime;
    tone(ctx, 740, t0, 0.1, 0.12, "sine");
    tone(ctx, 988, t0 + 0.08, 0.16, 0.14, "triangle");
    window.setTimeout(() => void ctx.close(), 400);
  } catch {
    /* ignore */
  }
}

/** Day Complete 本編ファンファーレ */
export function playDayCompleteFanfare(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime;
    tone(ctx, 523.25, t0, 0.12, 0.14);
    tone(ctx, 659.25, t0 + 0.11, 0.12, 0.16);
    tone(ctx, 783.99, t0 + 0.22, 0.14, 0.18);
    tone(ctx, 1046.5, t0 + 0.38, 0.28, 0.22);
    tone(ctx, 1318.5, t0 + 0.55, 0.22, 0.12, "sine");
    window.setTimeout(() => void ctx.close(), 1400);
  } catch {
    /* ignore */
  }
}

/** 連続記録が点いたときの短いキラッ */
export function playStreakCheckChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime;
    tone(ctx, 1174.7, t0, 0.1, 0.12, "sine");
    tone(ctx, 1568, t0 + 0.07, 0.14, 0.1, "triangle");
    window.setTimeout(() => void ctx.close(), 350);
  } catch {
    /* ignore */
  }
}

function dayCompleteBurst(opts: confetti.Options): void {
  confetti({
    ...opts,
    colors: COSMOS_COLORS,
    disableForReducedMotion: true,
  });
}

/** Day Complete 本編の多段紙吹雪（フル） */
export function triggerDayCompleteConfetti(): void {
  if (typeof window === "undefined" || prefersReducedMotion()) return;

  dayCompleteBurst({
    particleCount: 160,
    spread: 110,
    startVelocity: 55,
    scalar: 1.2,
    origin: { y: 0.52 },
  });

  window.setTimeout(() => {
    dayCompleteBurst({
      particleCount: 80,
      angle: 60,
      spread: 62,
      startVelocity: 50,
      origin: { x: 0, y: 0.72 },
    });
    dayCompleteBurst({
      particleCount: 80,
      angle: 120,
      spread: 62,
      startVelocity: 50,
      origin: { x: 1, y: 0.72 },
    });
  }, 200);

  window.setTimeout(() => {
    dayCompleteBurst({
      particleCount: 100,
      spread: 130,
      startVelocity: 38,
      origin: { y: 0.38 },
      ticks: 300,
    });
  }, 480);

  window.setTimeout(() => {
    dayCompleteBurst({
      particleCount: 60,
      spread: 360,
      startVelocity: 20,
      scalar: 0.7,
      origin: { y: 0.42 },
    });
  }, 900);
}

/**
 * 「今日はここまで」直後用 — 本編と同じ色味の短い一波。
 * 多段は出さず、画面を邪魔しない程度に留める。
 */
export function triggerDayCompleteConfettiLite(): void {
  if (typeof window === "undefined" || prefersReducedMotion()) return;

  dayCompleteBurst({
    particleCount: 70,
    spread: 95,
    startVelocity: 42,
    scalar: 1,
    origin: { y: 0.55 },
  });

  window.setTimeout(() => {
    dayCompleteBurst({
      particleCount: 28,
      angle: 60,
      spread: 48,
      startVelocity: 36,
      origin: { x: 0.08, y: 0.7 },
    });
    dayCompleteBurst({
      particleCount: 28,
      angle: 120,
      spread: 48,
      startVelocity: 36,
      origin: { x: 0.92, y: 0.7 },
    });
  }, 160);
}

let planetCompleteConfettiTimer: number | null = null;

/** 惑星完成画面用：画面を出ているあいだ左右から紙吹雪を出し続ける */
export function startPlanetCompleteConfettiLoop(): void {
  if (typeof window === "undefined" || prefersReducedMotion()) return;
  stopPlanetCompleteConfettiLoop();

  const burstSides = () => {
    dayCompleteBurst({
      particleCount: 4,
      angle: 60,
      spread: 58,
      startVelocity: 42,
      origin: { x: 0, y: 0.58 },
      ticks: 220,
    });
    dayCompleteBurst({
      particleCount: 4,
      angle: 120,
      spread: 58,
      startVelocity: 42,
      origin: { x: 1, y: 0.58 },
      ticks: 220,
    });
  };

  // 最初に少し多め
  dayCompleteBurst({
    particleCount: 90,
    spread: 100,
    startVelocity: 48,
    origin: { y: 0.55 },
  });
  burstSides();

  const tick = () => {
    burstSides();
    planetCompleteConfettiTimer = window.setTimeout(tick, 520);
  };
  planetCompleteConfettiTimer = window.setTimeout(tick, 520);
}

export function stopPlanetCompleteConfettiLoop(): void {
  if (typeof window === "undefined") return;
  if (planetCompleteConfettiTimer != null) {
    window.clearTimeout(planetCompleteConfettiTimer);
    planetCompleteConfettiTimer = null;
  }
  confetti.reset();
}

/** 連続記録点灯用の小バースト */
export function triggerStreakSparkConfetti(): void {
  if (typeof window === "undefined" || prefersReducedMotion()) return;
  confetti({
    particleCount: 36,
    spread: 55,
    startVelocity: 28,
    origin: { y: 0.42 },
    colors: ["#ffb703", "#ffd60a", "#ffffff"],
    scalar: 0.85,
    disableForReducedMotion: true,
  });
}
