export type HapticPattern = "light" | "success" | "celebration";

const PATTERNS: Record<HapticPattern, number | number[]> = {
  light: 12,
  success: [18, 40, 28],
  celebration: [30, 50, 40, 50, 60],
};

export function triggerHaptic(pattern: HapticPattern): void {
  if (typeof navigator === "undefined" || !navigator.vibrate) return;
  try {
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // ignore unsupported environments
  }
}
