"use client";

import { useEffect, useRef, useState } from "react";
import { PlanetVisual } from "@/components/cosmos/PlanetVisual";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

type Phase = "void" | "spark" | "blast" | "sun" | "caption";

interface BigBangAnimationProps {
  onFinished: () => void;
}

const TOTAL_MS = 5200;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  hue: number;
}

/**
 * 初回専用 Big Bang。
 * 闇 → 一点の光 → 爆ぜ → 粒子 → 太陽が残る → 「まずは太陽から」
 */
export function BigBangAnimation({ onFinished }: BigBangAnimationProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<Phase>("void");
  const [flash, setFlash] = useState(0);
  const startedAt = useRef<number>(0);
  const particles = useRef<Particle[]>([]);
  const raf = useRef<number>(0);
  const finished = useRef(false);
  const phaseRef = useRef<Phase>("void");

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    cancelAnimationFrame(raf.current);
    onFinished();
  };

  const setPhaseSafe = (next: Phase) => {
    if (phaseRef.current === next) return;
    phaseRef.current = next;
    setPhase(next);
  };

  useEffect(() => {
    startedAt.current = performance.now();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const spawnBlast = (cx: number, cy: number) => {
      const next: Particle[] = [];
      for (let i = 0; i < 160; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 280;
        next.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.9 + Math.random() * 1.6,
          size: 0.6 + Math.random() * 2.8,
          hue: 28 + Math.random() * 42,
        });
      }
      for (let i = 0; i < 40; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 10 + Math.random() * 60;
        next.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 1.8 + Math.random() * 1.4,
          size: 1.2 + Math.random() * 3.5,
          hue: 200 + Math.random() * 40,
        });
      }
      particles.current = next;
    };

    let blasted = false;

    const tick = (now: number) => {
      const elapsed = now - startedAt.current;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w / 2;
      const cy = h / 2;
      const tNorm = elapsed / TOTAL_MS;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#02040c";
      ctx.fillRect(0, 0, w, h);

      // 遠景の微かな星
      if (elapsed > 1800) {
        const starAlpha = Math.min(0.55, (elapsed - 1800) / 2000);
        ctx.globalAlpha = starAlpha;
        for (let i = 0; i < 48; i++) {
          const sx = ((i * 97) % w) + (i % 7);
          const sy = ((i * 53) % h) + (i % 5);
          ctx.fillStyle = "#dce8ff";
          ctx.fillRect(sx, sy, i % 5 === 0 ? 1.6 : 1, i % 5 === 0 ? 1.6 : 1);
        }
        ctx.globalAlpha = 1;
      }

      if (elapsed < 700) {
        setPhaseSafe("void");
        const pulse = Math.max(0, (elapsed - 180) / 520);
        const r = 1.2 + pulse * 3.5;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 8);
        g.addColorStop(0, `rgba(255,255,255,${0.15 + pulse * 0.85})`);
        g.addColorStop(0.4, `rgba(255,220,160,${0.2 * pulse})`);
        g.addColorStop(1, "rgba(255,180,80,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${0.4 + pulse * 0.6})`;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(0.8, r * 0.45), 0, Math.PI * 2);
        ctx.fill();
      } else if (elapsed < 1400) {
        setPhaseSafe("spark");
        if (!blasted) {
          blasted = true;
          spawnBlast(cx, cy);
          setFlash(1);
          window.setTimeout(() => setFlash(0), 220);
        }
        const shock = (elapsed - 700) / 700;
        for (let i = 0; i < 3; i++) {
          const rr = 20 + shock * (180 + i * 90);
          ctx.strokeStyle = `rgba(255,${210 - i * 30},160,${(1 - shock) * (0.55 - i * 0.12)})`;
          ctx.lineWidth = 2.5 - i * 0.5;
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          ctx.stroke();
        }
        const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 90);
        core.addColorStop(0, "rgba(255,255,255,0.95)");
        core.addColorStop(0.25, "rgba(255,210,120,0.7)");
        core.addColorStop(1, "rgba(255,120,40,0)");
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(cx, cy, 90, 0, Math.PI * 2);
        ctx.fill();
      } else {
        setPhaseSafe(
          elapsed < 3200 ? "blast" : elapsed < 4200 ? "sun" : "caption"
        );
      }

      // particles
      const dt = 1 / 60;
      const list = particles.current;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.985;
        p.vy *= 0.985;
        const fade = Math.max(0, 1 - p.life / p.maxLife);
        if (fade <= 0) continue;
        ctx.beginPath();
        ctx.fillStyle = `hsla(${p.hue}, 90%, ${65 + fade * 20}%, ${fade * 0.9})`;
        ctx.arc(p.x, p.y, p.size * (0.6 + fade), 0, Math.PI * 2);
        ctx.fill();
      }

      // 収束する淡い光（太陽形成）
      if (elapsed > 2600) {
        const form = Math.min(1, (elapsed - 2600) / 1400);
        const sunGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 70 + form * 40);
        sunGlow.addColorStop(0, `rgba(255,245,210,${0.55 * form})`);
        sunGlow.addColorStop(0.35, `rgba(255,180,70,${0.35 * form})`);
        sunGlow.addColorStop(1, "rgba(255,120,40,0)");
        ctx.fillStyle = sunGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, 110, 0, Math.PI * 2);
        ctx.fill();
      }

      if (tNorm < 1 && !finished.current) {
        raf.current = requestAnimationFrame(tick);
      } else if (!finished.current) {
        window.setTimeout(finish, 350);
      }
    };

    raf.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf.current);
      window.removeEventListener("resize", resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showSun = phase === "sun" || phase === "caption";
  const showCaption = phase === "caption";

  return (
    <div className="bigbang-root" role="img" aria-label={t("cosmos.bigBangAria")}>
      <canvas ref={canvasRef} className="bigbang-canvas" />
      <div
        className="bigbang-flash"
        style={{ opacity: flash }}
        aria-hidden
      />

      <div
        className={`bigbang-sun${showSun ? " bigbang-sun--visible" : ""}`}
        aria-hidden
      >
        <PlanetVisual id="sun" progress={0.12} size={120} active living interactive={false} />
      </div>

      <div
        className={`bigbang-caption${showCaption ? " bigbang-caption--visible" : ""}`}
      >
        <p className="bigbang-caption__kicker">{t("cosmos.bigBangKicker")}</p>
        <h1 className="bigbang-caption__title">{t("cosmos.bigBangTitle")}</h1>
        <p className="bigbang-caption__sub">{t("cosmos.bigBangSub")}</p>
      </div>

      <button
        type="button"
        className="bigbang-skip"
        onClick={() => {
          emitTapFeedback("light");
          finish();
        }}
      >
        {t("common.skip")}
      </button>
    </div>
  );
}
