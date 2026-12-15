import {
  CELESTIAL_ORDER,
  defaultCosmosProgress,
  isPlanetId,
  type CosmosProgress,
  type PlanetId,
} from "./types";

export function normalizeCosmosProgress(raw: unknown): CosmosProgress {
  const base = defaultCosmosProgress();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<CosmosProgress>;

  const bodies = { ...base.bodies };
  if (r.bodies && typeof r.bodies === "object") {
    for (const id of CELESTIAL_ORDER) {
      const b = (r.bodies as Record<string, unknown>)[id];
      if (!b || typeof b !== "object") continue;
      const item = b as { investedSeconds?: unknown; completedAt?: unknown };
      bodies[id] = {
        investedSeconds: Math.max(
          0,
          typeof item.investedSeconds === "number" ? item.investedSeconds : 0
        ),
        completedAt:
          typeof item.completedAt === "string" ? item.completedAt : null,
      };
    }
  }

  let activePlanetId: PlanetId | null = null;
  if (typeof r.activePlanetId === "string" && isPlanetId(r.activePlanetId)) {
    activePlanetId = r.activePlanetId;
  }

  return {
    committedStudySeconds: Math.max(
      0,
      typeof r.committedStudySeconds === "number" ? r.committedStudySeconds : 0
    ),
    bodies,
    activePlanetId,
    bigBangSeenAt:
      typeof r.bigBangSeenAt === "string" ? r.bigBangSeenAt : null,
    sunActivatedAt:
      typeof r.sunActivatedAt === "string" ? r.sunActivatedAt : null,
  };
}
