import {
  CELESTIAL_DEFS,
  CELESTIAL_ORDER,
  defaultBodyProgress,
  defaultCosmosProgress,
  isPlanetId,
  type CelestialId,
  type CosmosProgress,
  type FormationStage,
  type PlanetId,
} from "./types";
import { translate } from "@/lib/i18n";

export { normalizeCosmosProgress } from "./normalize";

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export function bodyProgressRatio(
  cosmos: CosmosProgress,
  id: CelestialId
): number {
  const def = CELESTIAL_DEFS[id];
  const invested = cosmos.bodies[id]?.investedSeconds ?? 0;
  if (def.targetSeconds <= 0) return 0;
  return clamp01(invested / def.targetSeconds);
}

export function bodyProgressPercent(
  cosmos: CosmosProgress,
  id: CelestialId
): number {
  return Math.round(bodyProgressRatio(cosmos, id) * 100);
}

/**
 * 表示用: 秒 → ロケールに応じた短縮（ja: 「20分」「1時間」「2時間10分」 / en: 「20m」「1h」「2h10m」）
 * 正数の時間だけ時間、残りは分。小数の時間は使わない。
 */
export function formatHoursCompact(seconds: number): string {
  const totalMin = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return translate("common.compactMin", { n: m });
  if (m <= 0) return translate("common.compactHour", { n: h });
  return translate("common.compactHourMin", { h, m });
}

export function bodyInvestedSeconds(
  cosmos: CosmosProgress,
  id: CelestialId
): number {
  return cosmos.bodies[id]?.investedSeconds ?? 0;
}

/** 例: 「20分 / 2時間」「1時間10分 / 3時間」（内部の進捗計算はそのまま比率で行う） */
export function bodyHoursProgressLabel(
  cosmos: CosmosProgress,
  id: CelestialId
): string {
  const invested = bodyInvestedSeconds(cosmos, id);
  const target = CELESTIAL_DEFS[id].targetSeconds;
  return `${formatHoursCompact(invested)} / ${formatHoursCompact(target)}`;
}

export function isBodyComplete(
  cosmos: CosmosProgress,
  id: CelestialId
): boolean {
  const body = cosmos.bodies[id];
  if (body?.completedAt) return true;
  return bodyProgressRatio(cosmos, id) >= 1;
}

/** 完成済み天体の個数（太陽含む） */
export function countCompletedBodies(cosmos: CosmosProgress): number {
  return CELESTIAL_ORDER.filter((id) => isBodyComplete(cosmos, id)).length;
}

export function isSunActivated(cosmos: CosmosProgress): boolean {
  return !!cosmos.sunActivatedAt || isBodyComplete(cosmos, "sun");
}

/** ホーム／勉強中に時間を入れる天体（太陽強制 → 以降は選択した惑星） */
export function resolveFocusBodyId(cosmos: CosmosProgress): CelestialId {
  if (!isSunActivated(cosmos)) return "sun";
  if (
    cosmos.activePlanetId &&
    isPlanetId(cosmos.activePlanetId) &&
    !isBodyComplete(cosmos, cosmos.activePlanetId)
  ) {
    return cosmos.activePlanetId;
  }
  // 未選択 or 選択中が完成済み：太陽（完成済み）を表示。投資は no-op
  return "sun";
}

/**
 * 画面に出す天体。完成直後は太陽へ飛ばさず、いま完成した惑星を残す。
 * （太陽スナップ＋別PNG読み込みで切替が極端に遅くなるのを防ぐ）
 */
export function resolveDisplayBodyId(cosmos: CosmosProgress): CelestialId {
  if (!isSunActivated(cosmos)) return "sun";
  if (cosmos.activePlanetId && isPlanetId(cosmos.activePlanetId)) {
    return cosmos.activePlanetId;
  }
  return resolveHomeBuildStatus(cosmos).id;
}

export type HomeBuildStatusPhase = "building" | "complete";

export interface HomeBuildStatus {
  id: CelestialId;
  phase: HomeBuildStatusPhase;
}

/**
 * ホーム上部ステータス枠用。
 * 進行中 → building。完成済みで次の天体に進んでいない → complete。
 */
export function resolveHomeBuildStatus(
  cosmos: CosmosProgress
): HomeBuildStatus {
  if (!isSunActivated(cosmos)) {
    return {
      id: "sun",
      phase: isBodyComplete(cosmos, "sun") ? "complete" : "building",
    };
  }

  if (
    cosmos.activePlanetId &&
    isPlanetId(cosmos.activePlanetId) &&
    !isBodyComplete(cosmos, cosmos.activePlanetId)
  ) {
    return { id: cosmos.activePlanetId, phase: "building" };
  }

  // 次未選択：直近で完成した天体を「〇〇完成」に出す
  let latestId: CelestialId = "sun";
  let latestAt = cosmos.bodies.sun?.completedAt ?? cosmos.sunActivatedAt ?? "";
  for (const id of Object.keys(cosmos.bodies) as CelestialId[]) {
    const at = cosmos.bodies[id]?.completedAt;
    if (at && at >= latestAt) {
      latestAt = at;
      latestId = id;
    }
  }
  return { id: latestId, phase: "complete" };
}

/** いま構築中の惑星（選択中かつ未完成）。なければ null */
export function resolveBuildingPlanetId(
  cosmos: CosmosProgress
): PlanetId | null {
  const id = cosmos.activePlanetId;
  if (id && isPlanetId(id) && !isBodyComplete(cosmos, id)) return id;
  return null;
}

/**
 * 太陽前は惑星ロック。
 * いずれかの惑星を構築中は、未完成の他惑星はロック（完成するまで他は構築不可）。
 * 完成済みは常に解除（太陽系図でカラーのまま残す）。
 */
export function isBodyUnlocked(
  cosmos: CosmosProgress,
  id: CelestialId
): boolean {
  if (id === "sun") return true;
  if (!isSunActivated(cosmos)) return false;
  if (isBodyComplete(cosmos, id)) return true;
  const building = resolveBuildingPlanetId(cosmos);
  if (building) return id === building;
  return true;
}

/** マップから進行する惑星を選ぶ（進捗秒は各ボディに保存されたまま） */
export function selectActivePlanet(
  cosmos: CosmosProgress,
  id: PlanetId
): CosmosProgress {
  if (!isSunActivated(cosmos)) return cosmos;
  if (isBodyComplete(cosmos, id)) return cosmos;
  const building = resolveBuildingPlanetId(cosmos);
  if (building && building !== id) return cosmos;
  return { ...cosmos, activePlanetId: id };
}

/**
 * 惑星をもう一度／最初から作る。
 * 進捗をリセットし、進行中として選ぶ（他惑星の進捗は触らない）。
 * 別惑星を構築中は不可。
 */
export function rebuildPlanet(
  cosmos: CosmosProgress,
  id: PlanetId
): CosmosProgress {
  if (!isSunActivated(cosmos)) return cosmos;
  const building = resolveBuildingPlanetId(cosmos);
  if (building && building !== id) return cosmos;
  return {
    ...cosmos,
    activePlanetId: id,
    bodies: {
      ...cosmos.bodies,
      [id]: { investedSeconds: 0, completedAt: null },
    },
  };
}

/**
 * 4段階進化（進捗比率 0–1）
 * 0–29% 岩石 / 30–59% 大気 / 60–89% 海洋・コア / 90–100% 完全体
 */
export function formationStage(progress01: number): FormationStage {
  const p = clamp01(progress01);
  if (p >= 0.9) return "complete";
  if (p >= 0.6) return "ocean";
  if (p >= 0.3) return "atmosphere";
  return "rock";
}

const EARTH_FAITHFUL_PX = 56;
const MAX_FAITHFUL_PX = 220;
const MIN_FAITHFUL_PX = 18;

/**
 * ほぼ実寸比の表示直径（px）。
 * 太陽は上限クリップしつつ、惑星同士の相対は維持。
 */
export function faithfulDiameterPx(
  id: CelestialId,
  baseEarthPx = EARTH_FAITHFUL_PX
): number {
  const ratio = CELESTIAL_DEFS[id].diameterRatio;
  if (id === "sun") {
    return Math.min(MAX_FAITHFUL_PX, Math.max(96, baseEarthPx * 3.2));
  }
  const raw = baseEarthPx * Math.sqrt(ratio);
  return Math.min(MAX_FAITHFUL_PX * 0.85, Math.max(MIN_FAITHFUL_PX, raw));
}

/** 軌道円モード用（見やすさ優先） */
export function orbitDiameterPx(id: CelestialId, basePx = 36): number {
  return Math.round(basePx * CELESTIAL_DEFS[id].orbitDisplayScale);
}

function investIntoBody(
  cosmos: CosmosProgress,
  id: CelestialId,
  seconds: number
): { cosmos: CosmosProgress; used: number } {
  if (seconds <= 0) return { cosmos, used: 0 };
  const def = CELESTIAL_DEFS[id];
  const current = cosmos.bodies[id] ?? defaultBodyProgress();
  if (current.completedAt || current.investedSeconds >= def.targetSeconds) {
    return { cosmos, used: 0 };
  }
  const room = def.targetSeconds - current.investedSeconds;
  const used = Math.min(seconds, room);
  const invested = current.investedSeconds + used;
  const done = invested >= def.targetSeconds;
  const completedAt = done
    ? current.completedAt ?? new Date().toISOString()
    : current.completedAt;

  let next: CosmosProgress = {
    ...cosmos,
    bodies: {
      ...cosmos.bodies,
      [id]: { investedSeconds: invested, completedAt },
    },
  };

  if (id === "sun" && done && !next.sunActivatedAt) {
    next = {
      ...next,
      sunActivatedAt: completedAt,
      // 太陽後はマップで好きな惑星を選ぶ
      activePlanetId: null,
    };
  } else if (id !== "sun" && done && next.activePlanetId === id) {
    // 完成したら選択解除（他の進行中の進捗はそのまま）
    next = { ...next, activePlanetId: null };
  }

  return { cosmos: next, used };
}

/**
 * 勉強秒をフォーカス天体へ投入する。
 * 余りは次の天体へ自動繰り越しせず、選択中の1体にだけ入る。
 */
export function applyStudySecondsToCosmos(
  cosmos: CosmosProgress,
  seconds: number
): CosmosProgress {
  if (seconds <= 0) return cosmos;
  const next: CosmosProgress = {
    ...cosmos,
    committedStudySeconds: cosmos.committedStudySeconds + seconds,
  };
  const focus = resolveFocusBodyId(next);
  return investIntoBody(next, focus, seconds).cosmos;
}

/** 表示用: 確定分 + いま勉強中の仮投入を反映したスナップショット */
export function previewCosmosWithLiveSeconds(
  cosmos: CosmosProgress,
  liveStudyingSeconds: number
): CosmosProgress {
  if (liveStudyingSeconds <= 0) return cosmos;
  const previewBase: CosmosProgress = {
    ...cosmos,
    committedStudySeconds: cosmos.committedStudySeconds,
  };
  const focus = resolveFocusBodyId(previewBase);
  return investIntoBody(previewBase, focus, liveStudyingSeconds).cosmos;
}

export function emptyCosmos(): CosmosProgress {
  return defaultCosmosProgress();
}
