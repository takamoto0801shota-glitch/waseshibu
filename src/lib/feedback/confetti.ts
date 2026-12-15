import confetti from "canvas-confetti";
import type { CelebrationLevel } from "@/lib/v4Events";

function fire(particleCount: number, spread: number, startVelocity: number) {
  confetti({
    particleCount,
    spread,
    startVelocity,
    origin: { y: 0.65 },
    colors: ["#f5a623", "#e85d4c", "#e8689a", "#4a9b8e", "#6bc4b6"],
    disableForReducedMotion: true,
  });
}

export function triggerConfetti(level: CelebrationLevel): void {
  if (level === "none" || typeof window === "undefined") return;

  if (level === "light") {
    fire(40, 60, 28);
    return;
  }

  if (level === "medium") {
    fire(80, 70, 35);
    window.setTimeout(() => {
      confetti({
        particleCount: 50,
        angle: 60,
        spread: 55,
        origin: { x: 0, y: 0.7 },
        colors: ["#f5a623", "#e85d4c", "#e8689a"],
        disableForReducedMotion: true,
      });
      confetti({
        particleCount: 50,
        angle: 120,
        spread: 55,
        origin: { x: 1, y: 0.7 },
        colors: ["#4a9b8e", "#6bc4b6", "#f5a623"],
        disableForReducedMotion: true,
      });
    }, 180);
    return;
  }

  // full
  const duration = 2800;
  const end = Date.now() + duration;
  const cosmos = ["#ffb703", "#ffd60a", "#00b4d8", "#90e0ef", "#fb8500", "#ffffff"];

  const frame = () => {
    confetti({
      particleCount: 5,
      angle: 60,
      spread: 70,
      origin: { x: 0, y: 0.55 },
      colors: cosmos,
      disableForReducedMotion: true,
    });
    confetti({
      particleCount: 5,
      angle: 120,
      spread: 70,
      origin: { x: 1, y: 0.55 },
      colors: cosmos,
      disableForReducedMotion: true,
    });

    if (Date.now() < end) {
      requestAnimationFrame(frame);
    }
  };

  frame();
  fire(140, 110, 48);
}
