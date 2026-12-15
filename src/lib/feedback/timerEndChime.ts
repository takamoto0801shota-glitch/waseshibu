/** タイマー終了時の短いチャイム（フォアグラウンド用） */
export function playTimerEndChime(): void {
  if (typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.start(start);
      osc.stop(start + duration + 0.05);
    };
    const t0 = ctx.currentTime;
    playTone(880, t0, 0.18);
    playTone(660, t0 + 0.2, 0.28);
    playTone(880, t0 + 0.52, 0.22);
    window.setTimeout(() => void ctx.close(), 900);
  } catch {
    /* 非対応環境 */
  }
}
