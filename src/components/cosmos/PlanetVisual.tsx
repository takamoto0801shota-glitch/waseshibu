"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { CelestialId } from "@/lib/cosmos/types";
import { CELESTIAL_DEFS } from "@/lib/cosmos/types";
import {
  evolutionStageAssetPath,
  evolutionStageFromProgress,
  evolutionStageLocalProgress,
  evolutionToFormationBucket,
  type EvolutionStage,
} from "@/lib/cosmos/evolutionStage";

export interface PlanetVisualProps {
  id: CelestialId;
  progress: number;
  size: number;
  dimmed?: boolean;
  active?: boolean;
  living?: boolean;
  interactive?: boolean;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
  onTap?: () => void;
  /** Stage 上昇時の演出を無効化（マップの一括描画など） */
  suppressEvolveAnim?: boolean;
  /** Stage 切替をクロスフェード（/complete の連続再生用） */
  morphStages?: boolean;
}

const STAGE_MORPH_MS = 560;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

const ROCK_SRC = "/cosmos/formation/formation-rock.png";
const ATMO_SRC = "/cosmos/formation/formation-atmosphere.png";
const MOLTEN_SRC = "/cosmos/formation/formation-molten.png";
/** 完成太陽（元の色味・テクスチャ） */
const SUN_SRC = "/cosmos/formation/formation-sun.png";

/** 後期ステージは既存 formation PNG（見た目の本体は維持） */
function lateStageSrc(id: CelestialId, stage: EvolutionStage): string {
  if (id === "sun") {
    if (stage <= 7) return MOLTEN_SRC;
    return SUN_SRC;
  }
  if (stage <= 6) return `/cosmos/formation/${id}-p3.png`;
  return `/cosmos/formation/${id}-p4.png`;
}

function isGasGiant(id: CelestialId): boolean {
  return id === "jupiter" || id === "saturn" || id === "uranus" || id === "neptune";
}

function isOceanWorld(id: CelestialId): boolean {
  return id === "earth" || id === "neptune" || id === "uranus";
}

/**
 * 天体ビジュアル — Stage 1–10 を物質・構造で明確に差別化。
 * 後期は既存惑星テクスチャ＋誇張オーバーレイ。
 */
export function PlanetVisual({
  id,
  progress,
  size,
  dimmed = false,
  active = false,
  living = false,
  interactive = true,
  className = "",
  "aria-hidden": ariaHidden,
  onTap,
  suppressEvolveAnim = false,
  morphStages = false,
}: PlanetVisualProps) {
  const [touchEffect, setTouchEffect] = useState(false);
  const [assetOk, setAssetOk] = useState(false);
  const [evolving, setEvolving] = useState(false);
  const prevStageRef = useRef<EvolutionStage | null>(null);
  const layerRef = useRef<{
    stage: EvolutionStage;
    assetSrc: string;
    assetOk: boolean;
    local: number;
  } | null>(null);
  const [outgoing, setOutgoing] = useState<{
    key: string;
    src: string | null;
    stage: EvolutionStage;
    local: number;
  } | null>(null);

  const p = clamp01(progress);
  const stage = evolutionStageFromProgress(p);
  const local = evolutionStageLocalProgress(p);
  const bucket = evolutionToFormationBucket(stage);
  const isSun = id === "sun";
  const palette = CELESTIAL_DEFS[id].palette;
  const assetSrc = evolutionStageAssetPath(id, stage);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setAssetOk(true);
    };
    img.onerror = () => {
      if (!cancelled) setAssetOk(false);
    };
    // morph 中は旧アセットを残したまま次を先読み（フォールバックへ一瞬落ちない）
    if (!morphStages) setAssetOk(false);
    img.src = assetSrc;
    return () => {
      cancelled = true;
    };
  }, [assetSrc, morphStages]);

  useEffect(() => {
    if (suppressEvolveAnim) {
      prevStageRef.current = stage;
      return;
    }
    const prev = prevStageRef.current;
    prevStageRef.current = stage;
    if (prev == null || stage <= prev) return;
    setEvolving(true);
    const idTimer = window.setTimeout(() => setEvolving(false), 1100);
    return () => window.clearTimeout(idTimer);
  }, [stage, suppressEvolveAnim]);

  useEffect(() => {
    const prev = layerRef.current;
    if (
      morphStages &&
      prev &&
      prev.stage !== stage
    ) {
      setOutgoing({
        key: `${id}-out-${prev.stage}-${stage}`,
        src: prev.assetOk ? prev.assetSrc : null,
        stage: prev.stage,
        local: prev.local,
      });
      const clearId = window.setTimeout(() => setOutgoing(null), STAGE_MORPH_MS);
      layerRef.current = { stage, assetSrc, assetOk, local };
      return () => window.clearTimeout(clearId);
    }
    layerRef.current = { stage, assetSrc, assetOk, local };
  }, [morphStages, id, stage, assetSrc, assetOk, local]);

  const clickable = interactive && !!onTap;
  const endTouchEffect = () => setTouchEffect(false);

  // 全 Stage で完成体と同じ表示枠サイズ（見た目の内容差は維持）
  const presence = 1;
  const morphing = morphStages && outgoing != null;
  const imgStyle = {
    width: size * presence,
    height: size * presence,
  };

  return (
    <div
      className={`planet-visual planet-visual--evo planet-visual--${bucket}${
        isSun ? " planet-visual--sun" : ""
      }${dimmed ? " planet-visual--dimmed" : ""}${
        active ? " planet-visual--active" : ""
      }${living || stage >= 9 ? " planet-visual--living" : ""}${
        interactive ? " planet-visual--touch-effect" : ""
      }${touchEffect ? " planet-visual--touch-effect-on" : ""}${
        evolving ? " planet-visual--evolving" : ""
      }${morphing ? " planet-visual--morphing" : ""} planet-visual--stage-${stage} ${className}`.trim()}
      style={
        {
          width: size,
          height: size,
          cursor: interactive ? "pointer" : "default",
          overflow: "visible",
          ["--planet-progress" as string]: String(p),
          ["--evo-local" as string]: String(local),
          ["--evo-presence" as string]: String(presence),
          ["--evo-core" as string]: palette.core,
          ["--evo-mantle" as string]: palette.mantle,
          ["--evo-crust" as string]: palette.crust,
          ["--evo-ocean" as string]: palette.ocean,
          ["--evo-atmo" as string]: palette.atmosphere,
          ["--evo-hi" as string]: palette.highlight,
          ["--evo-ring" as string]: palette.ring ?? "transparent",
        } as CSSProperties
      }
      data-evo-stage={stage}
      aria-hidden={ariaHidden}
      role={clickable ? "button" : undefined}
      onPointerDown={
        interactive
          ? (e) => {
              if (e.pointerType === "mouse" && e.button !== 0) return;
              setTouchEffect(true);
            }
          : undefined
      }
      onPointerUp={interactive ? endTouchEffect : undefined}
      onPointerCancel={interactive ? endTouchEffect : undefined}
      onPointerLeave={interactive ? endTouchEffect : undefined}
      onClick={clickable ? () => onTap?.() : undefined}
    >
      <span className="planet-visual__aura" aria-hidden />
      {evolving ? (
        <span className="planet-visual__evolve-flash" aria-hidden />
      ) : null}

      {outgoing ? (
        outgoing.src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={outgoing.key}
            src={outgoing.src}
            alt=""
            draggable={false}
            className="planet-visual__evo-asset planet-visual__evo-asset--morph-out"
            style={imgStyle}
          />
        ) : (
          <div
            key={outgoing.key}
            className="planet-visual__morph-layer planet-visual__morph-layer--out"
            aria-hidden
          >
            <EvolutionFallback
              id={id}
              stage={outgoing.stage}
              local={outgoing.local}
              size={size}
              presence={presence}
              living={false}
            />
          </div>
        )
      ) : null}

      {assetOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${id}-s${stage}`}
          src={assetSrc}
          alt=""
          draggable={false}
          className={`planet-visual__evo-asset${
            morphing ? " planet-visual__evo-asset--morph-in" : ""
          }`}
          style={imgStyle}
        />
      ) : (
        <div
          className={
            morphing
              ? "planet-visual__morph-layer planet-visual__morph-layer--in"
              : undefined
          }
          aria-hidden
        >
          <EvolutionFallback
            id={id}
            stage={stage}
            local={local}
            size={size}
            presence={presence}
            living={living || active}
          />
        </div>
      )}
    </div>
  );
}

function EvolutionFallback({
  id,
  stage,
  local,
  size,
  presence,
  living,
}: {
  id: CelestialId;
  stage: EvolutionStage;
  local: number;
  size: number;
  presence: number;
  living: boolean;
}) {
  const isSun = id === "sun";
  const dim = size * presence;
  const hasRings = id === "saturn" || id === "uranus";
  const gas = isGasGiant(id);
  const oceanish = isOceanWorld(id) || gas;
  const live = living ? " evo-fall--live" : "";

  // —— Stage 1: ガス・塵（薄い雲が漂う／枠内に収める） ——
  if (stage === 1) {
    const wisps = 4 + Math.round(local * 8);
    return (
      <span
        className={`evo-fall evo-fall--gas evo-fall--s1${live}`}
        style={{ width: dim, height: dim }}
      >
        <span className="evo-fall__dust-core" aria-hidden />
        {Array.from({ length: wisps }, (_, i) => (
          <span
            key={i}
            className="evo-fall__wisp"
            style={{
              ["--i" as string]: i,
              opacity: 0.28 + local * 0.45 + (i % 3) * 0.08,
              transform: `rotate(${i * 47}deg) translate(${3 + (i % 5) * 2.2 + local * 2}%, 0) scale(${
                0.42 + local * 0.22
              })`,
              animationDelay: `${i * 0.35}s`,
            }}
          />
        ))}
      </span>
    );
  }

  // —— Stage 2: 小さな粒子が散らばる ——
  if (stage === 2) {
    const n = 8 + Math.round(local * 14);
    return (
      <span
        className={`evo-fall evo-fall--grit evo-fall--s2${live}`}
        style={{ width: dim, height: dim }}
      >
        {Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2 + local * 0.8;
          const r = 10 + (i % 6) * 4 + local * 4;
          const s = 4 + (i % 4) + Math.round(local * 3);
          return (
            <span
              key={i}
              className="evo-fall__grain"
              style={{
                left: `${50 + Math.cos(a) * r}%`,
                top: `${50 + Math.sin(a) * r}%`,
                width: s,
                height: s,
                opacity: 0.55 + local * 0.4,
                animationDelay: `${(i % 8) * 0.2}s`,
              }}
            />
          );
        })}
      </span>
    );
  }

  // —— Stage 3: 複数の岩石が離れて存在 ——
  if (stage === 3) {
    const n = 4 + Math.round(local * 5);
    return (
      <span
        className={`evo-fall evo-fall--cluster evo-fall--s3${live}`}
        style={{ width: dim, height: dim }}
      >
        {Array.from({ length: n }, (_, i) => (
          <span
            key={i}
            className="evo-fall__rock"
            style={{
              width: `${22 + (i % 3) * 9 + local * 6}%`,
              height: `${18 + (i % 4) * 8 + local * 5}%`,
              left: `${30 + ((i * 17) % 34)}%`,
              top: `${28 + ((i * 23) % 32)}%`,
              backgroundImage: `url(${ROCK_SRC})`,
              opacity: 0.75 + local * 0.2,
              animationDelay: `${i * 0.25}s`,
            }}
          />
        ))}
      </span>
    );
  }

  // —— Stage 4: 巨大な一つの塊 ——
  if (stage === 4) {
    return (
      <span
        className={`evo-fall evo-fall--lump evo-fall--s4${live}`}
        style={{ width: dim, height: dim }}
      >
        <span
          className="evo-fall__lump-core"
          style={{
            backgroundImage: `url(${ROCK_SRC})`,
            borderRadius: `${32 + local * 12}% ${52 - local * 8}% ${38 + local * 10}% ${
              56 - local * 6
            }% / ${40 + local * 8}% ${36}% ${58}% ${42}%`,
          }}
        />
        <span className="evo-fall__lump-shards" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className={`evo-fall__shard evo-fall__shard--${i}`} />
          ))}
        </span>
      </span>
    );
  }

  // —— Stage 5: 原始惑星（丸みが増す） ——
  if (stage === 5) {
    return (
      <span
        className={`evo-fall evo-fall--proto evo-fall--s5${live}`}
        style={{ width: dim, height: dim }}
      >
        <span
          className="evo-fall__proto-ball"
          style={{
            backgroundImage: `url(${isSun ? MOLTEN_SRC : ROCK_SRC})`,
            borderRadius: `${48 - (1 - local) * 12}%`,
          }}
        />
        <span
          className="evo-fall__proto-heat"
          style={{ opacity: 0.2 + local * 0.45 }}
          aria-hidden
        />
      </span>
    );
  }

  // —— Stage 6: ほぼ球体・表面形成（既存テクスチャ開始） ——
  if (stage === 6) {
    const mainSrc = lateStageSrc(id, stage);
    return (
      <span
        className={`evo-fall evo-fall--planet evo-fall--s6${live}`}
        style={{ width: dim, height: dim }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={mainSrc}
          alt=""
          draggable={false}
          className="evo-fall__body"
          style={{
            filter: "saturate(0.45) brightness(0.88) contrast(1.05)",
          }}
        />
        <span
          className="evo-fall__rough-mask"
          style={{ opacity: 0.55 - local * 0.35 }}
          aria-hidden
        />
      </span>
    );
  }

  // —— Stage 7: 大気が明確に広がる ——
  if (stage === 7) {
    const mainSrc = lateStageSrc(id, stage);
    return (
      <span
        className={`evo-fall evo-fall--planet evo-fall--s7 evo-fall--atmo-stage${live}`}
        style={{ width: dim, height: dim }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={ATMO_SRC}
          alt=""
          draggable={false}
          className="evo-fall__atmo evo-fall__atmo--bloom"
          style={{ opacity: 0.5 + local * 0.35 }}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={mainSrc}
          alt=""
          draggable={false}
          className="evo-fall__body"
          style={{ filter: "saturate(0.75) brightness(0.96)" }}
        />
        <span className="evo-fall__atmo-ring" aria-hidden />
      </span>
    );
  }

  // —— Stage 8: 海／帯が現れる ——
  if (stage === 8) {
    const mainSrc = lateStageSrc(id, stage);
    return (
      <span
        className={`evo-fall evo-fall--planet evo-fall--s8 evo-fall--ocean-stage${live}`}
        style={{ width: dim, height: dim }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={ATMO_SRC}
          alt=""
          draggable={false}
          className="evo-fall__atmo"
          style={{ opacity: 0.48 }}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mainSrc} alt="" draggable={false} className="evo-fall__body" />
        {oceanish ? (
          <span
            className={`evo-fall__ocean${gas ? " evo-fall__ocean--bands" : ""}`}
            style={{ opacity: 0.4 + local * 0.35 }}
            aria-hidden
          />
        ) : (
          <span
            className="evo-fall__molten-veins"
            style={{ opacity: 0.35 + local * 0.3 }}
            aria-hidden
          />
        )}
        {hasRings ? <span className="evo-fall__ring evo-fall__ring--grow" aria-hidden /> : null}
        {isSun ? <span className="evo-fall__flare" aria-hidden /> : null}
      </span>
    );
  }

  // —— Stage 9: 特徴（大陸／嵐／輪）がはっきり ——
  if (stage === 9) {
    const mainSrc = lateStageSrc(id, stage);
    return (
      <span
        className={`evo-fall evo-fall--planet evo-fall--s9 evo-fall--land-stage${live}`}
        style={{ width: dim, height: dim }}
      >
        {!isSun ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={ATMO_SRC}
            alt=""
            draggable={false}
            className="evo-fall__atmo"
            style={{ opacity: 0.4 }}
          />
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={mainSrc}
          alt=""
          draggable={false}
          className="evo-fall__body evo-fall__body--glow"
        />
        {oceanish && !isSun ? (
          <span className="evo-fall__ocean" style={{ opacity: 0.3 }} aria-hidden />
        ) : null}
        {!isSun && !gas ? (
          <span className="evo-fall__lands" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`evo-fall__land evo-fall__land--${i}`} />
            ))}
          </span>
        ) : null}
        {gas ? <span className="evo-fall__storm" aria-hidden /> : null}
        {hasRings ? <span className="evo-fall__ring" aria-hidden /> : null}
        {isSun ? <span className="evo-fall__flare evo-fall__flare--strong" aria-hidden /> : null}
      </span>
    );
  }

  // —— Stage 10: 完成 ——
  const mainSrc = lateStageSrc(id, stage);
  return (
    <span
      className={`evo-fall evo-fall--planet evo-fall--s10 evo-fall--complete-stage${live}`}
      style={{ width: dim, height: dim }}
    >
      {!isSun ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={ATMO_SRC}
          alt=""
          draggable={false}
          className="evo-fall__atmo"
          style={{ opacity: 0.55 }}
        />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mainSrc}
        alt=""
        draggable={false}
        className="evo-fall__body evo-fall__body--glow"
      />
      {oceanish && !isSun ? (
        <span className="evo-fall__ocean" style={{ opacity: 0.34 }} aria-hidden />
      ) : null}
      {!isSun && !gas ? (
        <span className="evo-fall__lands" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`evo-fall__land evo-fall__land--${i}`} />
          ))}
        </span>
      ) : null}
      {gas ? <span className="evo-fall__storm" aria-hidden /> : null}
      {hasRings ? <span className="evo-fall__ring" aria-hidden /> : null}
      {isSun ? <span className="evo-fall__flare evo-fall__flare--strong" aria-hidden /> : null}
      <span className="evo-fall__complete-ring" aria-hidden />
    </span>
  );
}
