"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PlanetVisual } from "@/components/cosmos/PlanetVisual";
import { useTranslation } from "@/components/LocaleProvider";
import {
  bodyHoursProgressLabel,
  bodyProgressRatio,
  isBodyComplete,
  isBodyUnlocked,
  previewCosmosWithLiveSeconds,
} from "@/lib/cosmos/progress";
import type { CosmosProgress } from "@/lib/cosmos/types";
import {
  type CelestialId,
  type PlanetId,
} from "@/lib/cosmos/types";
import { resolveStudyingLiveSegmentSeconds } from "@/lib/v4Session";
import { useAppStore } from "@/store/useAppStore";

/**
 * 参考図どおり：太陽＝左下（半分以上見える）、惑星は右上へ対角線。
 * 軌道線は ellipsePoint と同じ式で path 化するので惑星と一致する。
 * 太陽をやや下へ寄せ、dock とのすき間を詰める。
 */
/** 参考図どおり：太陽＝左下（半分以上見える） */
const SUN = { x: 11, y: 78 };

/**
 * 惑星が乗る軌道（8本・自然な刻み）。
 * 1水星 2金星 3地球 4火星 5木星 6土星 7天王星 8海王星
 * 太陽〜水星だけ広く。等間隔の引き伸ばしはしない。
 */
const ORBIT_RX = [26, 36, 46, 56, 66, 76, 87, 98];
/**
 * 装飾リング（惑星なし）。外側のみ — 太陽周りの内側円盤は出さない。
 */
const DECOR_RX = [108, 118, 130, 144];
const ELLIPSE_RATIO = 0.46;
/** 長軸を左下→右上へ */
const ORBIT_TILT_DEG = 31;
/**
 * マップ上の軌道順（太陽に近い方から）。
 * 進捗データ用の PLANET_ORDER（水金地火木…）とは独立。
 */
const MAP_ORBIT_ORDER: PlanetId[] = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
];
/**
 * 各惑星を自分の軌道上に置きつつ、赤枠内で大きく角度を振って
 * 一直線を避け、重なりを優先して散らす。
 */
const ORBIT_ANGLES_DEG = [0, 48, -22, 18, 50, -12, 32, 6];

/**
 * 木星(74)の面積の1/4以上＝直径≥37。水星〜火星は個体差を残しつつ底上げ。
 * 木星型（木星・土星・天王星・海王星）は面積 1.3 倍（一辺 √1.3）。
 */
const GAS_GIANT_SCALE = Math.sqrt(1.3);
const PLANET_SIZE: Record<Exclude<CelestialId, "sun">, number> = {
  mercury: 38,
  venus: 46,
  earth: 50,
  mars: 42,
  jupiter: Math.round(74 * GAS_GIANT_SCALE),
  saturn: Math.round(64 * GAS_GIANT_SCALE * 1.5),
  uranus: Math.round(44 * GAS_GIANT_SCALE),
  neptune: Math.round(42 * GAS_GIANT_SCALE),
};

function BodyCaption({
  id,
  cosmos,
}: {
  id: CelestialId;
  cosmos: CosmosProgress;
}) {
  const { t } = useTranslation();
  return (
    <span className="cosmos-map-caption">
      <span className="cosmos-map-label">{t(`cosmos.bodies.${id}`)}</span>
      <span className="cosmos-map-hours">
        {bodyHoursProgressLabel(cosmos, id)}
      </span>
    </span>
  );
}

function useSunSize() {
  const [size, setSize] = useState(144);
  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // 以前の約 3/5
      setSize(Math.round(Math.min(w * 0.62, h * 0.3, 280) * 0.6));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return size;
}

function useLiveCosmos() {
  const cosmos = useAppStore((s) => s.cosmos);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const [now] = useState(() => Date.now());
  const live = isStudying
    ? resolveStudyingLiveSegmentSeconds({
        studyingStartedAt,
        now,
      })
    : 0;
  return useMemo(
    () => previewCosmosWithLiveSeconds(cosmos, live),
    [cosmos, live]
  );
}

function ellipsePoint(rx: number, angleDeg: number) {
  const ry = rx * ELLIPSE_RATIO;
  const a = (angleDeg * Math.PI) / 180;
  const tilt = (ORBIT_TILT_DEG * Math.PI) / 180;
  const ex = rx * Math.cos(a);
  const ey = ry * Math.sin(a);
  const xr = ex * Math.cos(tilt) - ey * Math.sin(tilt);
  const yr = ex * Math.sin(tilt) + ey * Math.cos(tilt);
  return {
    x: SUN.x + xr,
    y: SUN.y - yr,
  };
}

function orbitPathD(rx: number): string {
  const step = 2;
  const parts: string[] = [];
  for (let deg = 0; deg <= 360; deg += step) {
    const { x, y } = ellipsePoint(rx, deg);
    parts.push(`${deg === 0 ? "M" : "L"}${x.toFixed(3)} ${y.toFixed(3)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

const ORBIT_PATHS = ORBIT_RX.map((rx) => orbitPathD(rx));
const DECOR_PATHS = DECOR_RX.map((rx) => orbitPathD(rx));

/** 太陽系マップ。太陽完成後は惑星タップ → 下部カードに操作を出す */
export function CosmosSolarSystem({
  inspectId = null,
  onInspectIdChange,
}: {
  inspectId?: PlanetId | null;
  onInspectIdChange?: (id: PlanetId | null) => void;
} = {}) {
  const { t } = useTranslation();
  const cosmos = useLiveCosmos();
  const activePlanetId = useAppStore((s) => s.cosmos.activePlanetId);
  const stageRef = useRef<HTMLDivElement>(null);
  const sunSize = useSunSize();
  const [localInspectId, setLocalInspectId] = useState<PlanetId | null>(null);

  const controlled = onInspectIdChange != null;
  const inspected = controlled ? inspectId : localInspectId;
  const setInspectId = (next: PlanetId | null) => {
    if (controlled) onInspectIdChange(next);
    else setLocalInspectId(next);
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const blockTouch = (e: TouchEvent) => {
      // ボタン操作は許可
      const target = e.target as HTMLElement | null;
      if (target?.closest("button")) return;
      e.preventDefault();
    };
    const blockWheel = (e: WheelEvent) => {
      e.preventDefault();
    };
    el.addEventListener("touchmove", blockTouch, { passive: false });
    el.addEventListener("wheel", blockWheel, { passive: false });
    return () => {
      el.removeEventListener("touchmove", blockTouch);
      el.removeEventListener("wheel", blockWheel);
    };
  }, []);

  return (
    <div className="cosmos-map-wrap">
      <div
        ref={stageRef}
        className="cosmos-map-stage"
        role="img"
        aria-label={t("cosmos.title")}
      >
        <div className="cosmos-map-fx" aria-hidden>
          <span className="cosmos-map-fx__nebula cosmos-map-fx__nebula--a" />
          <span className="cosmos-map-fx__nebula cosmos-map-fx__nebula--b" />
          <span className="cosmos-map-fx__nebula cosmos-map-fx__nebula--c" />
          <span className="cosmos-map-fx__stars" />
          <span className="cosmos-map-fx__stars cosmos-map-fx__stars--slow" />
          <span className="cosmos-map-fx__sunburst" />
        </div>

        <svg
          className="cosmos-map-orbits"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          {DECOR_PATHS.map((d, i) => (
            <path
              key={`orbit-decor-${i}`}
              className="cosmos-map-orbit-el cosmos-map-orbit-el--decor"
              d={d}
              fill="none"
            />
          ))}
          {ORBIT_PATHS.map((d, i) => (
            <path
              key={`orbit-${i}`}
              className={`cosmos-map-orbit-el cosmos-map-orbit-el--${i}`}
              d={d}
              fill="none"
              style={{ animationDelay: `${i * 0.35}s` }}
            />
          ))}
        </svg>

        <div
          className="cosmos-map-body cosmos-map-body--sun cosmos-map-body--sun-hero"
          style={{ left: `${SUN.x}%`, top: `${SUN.y}%` }}
          aria-hidden
        >
          <PlanetVisual
            id="sun"
            progress={
              isBodyComplete(cosmos, "sun")
                ? 1
                : bodyProgressRatio(cosmos, "sun")
            }
            size={sunSize}
            interactive={false}
            suppressEvolveAnim
          />
          <BodyCaption id="sun" cosmos={cosmos} />
        </div>

        {MAP_ORBIT_ORDER.map((id, i) => {
          const { x, y } = ellipsePoint(ORBIT_RX[i], ORBIT_ANGLES_DEG[i]);
          const unlocked = isBodyUnlocked(cosmos, id);
          const isActive = activePlanetId === id;
          const isInspected = inspected === id;
          const complete = isBodyComplete(cosmos, id);

          return (
            <button
              key={id}
              type="button"
              className={`cosmos-map-body cosmos-map-body--${id}${
                unlocked ? "" : " cosmos-map-body--locked"
              }${isActive ? " cosmos-map-body--active" : ""}${
                isInspected ? " cosmos-map-body--inspected" : ""
              }${complete ? " cosmos-map-body--complete" : ""}`}
              style={{ left: `${x}%`, top: `${y}%` }}
              aria-label={t(`cosmos.bodies.${id}`)}
              aria-pressed={isInspected}
              onClick={() => {
                setInspectId(inspected === id ? null : id);
              }}
            >
              <PlanetVisual
                id={id}
                progress={
                  complete ? 1 : bodyProgressRatio(cosmos, id)
                }
                size={PLANET_SIZE[id]}
                dimmed={!unlocked}
                active={isActive || isInspected}
                living={complete || isActive}
                interactive={false}
                suppressEvolveAnim
              />
              <BodyCaption id={id} cosmos={cosmos} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
