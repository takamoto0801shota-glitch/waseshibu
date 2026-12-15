import type { DailyRecord } from "@/lib/types";
import {
  CELESTIAL_ORDER,
  defaultCosmosProgress,
  isPlanetId,
  type CosmosProgress,
  type PlanetId,
} from "@/lib/cosmos/types";
import { normalizeCosmosProgress } from "@/lib/cosmos/normalize";

/**
 * 宇宙進捗を「減らない」方向に統合する。
 * 空クラウド／浅い上書きで数日後に進捗が消えるのを防ぐ。
 */
export function mergeCosmosProgressPreferMax(
  ...sources: (CosmosProgress | null | undefined | unknown)[]
): CosmosProgress {
  let result = defaultCosmosProgress();

  for (const raw of sources) {
    if (raw == null) continue;
    const c = normalizeCosmosProgress(raw);
    const bodies = { ...result.bodies };
    for (const id of CELESTIAL_ORDER) {
      const a = bodies[id];
      const b = c.bodies[id];
      bodies[id] = {
        investedSeconds: Math.max(a.investedSeconds, b.investedSeconds),
        completedAt: a.completedAt ?? b.completedAt,
      };
    }

    const richerActive: PlanetId | null =
      c.committedStudySeconds > result.committedStudySeconds
        ? c.activePlanetId
        : result.activePlanetId;
    const activePlanetId: PlanetId | null =
      richerActive ??
      result.activePlanetId ??
      c.activePlanetId ??
      null;
    const safeActive =
      activePlanetId && isPlanetId(activePlanetId) ? activePlanetId : null;

    result = {
      committedStudySeconds: Math.max(
        result.committedStudySeconds,
        c.committedStudySeconds
      ),
      bodies,
      activePlanetId: safeActive,
      bigBangSeenAt: result.bigBangSeenAt ?? c.bigBangSeenAt,
      sunActivatedAt: result.sunActivatedAt ?? c.sunActivatedAt,
    };
  }

  return result;
}

/**
 * 日次記録を日付キーで統合。同じ日は分の大きい方を残す。
 */
export function mergeDailyRecordsPreferMax(
  ...lists: (DailyRecord[] | null | undefined)[]
): DailyRecord[] {
  const byDate = new Map<string, DailyRecord>();

  for (const list of lists) {
    if (!list?.length) continue;
    for (const row of list) {
      if (!row || typeof row.date !== "string" || !row.date) continue;
      const studyMinutes = Math.max(
        0,
        typeof row.studyMinutes === "number" ? row.studyMinutes : 0
      );
      const unlockedMinutes = Math.max(
        0,
        typeof row.unlockedMinutes === "number" ? row.unlockedMinutes : 0
      );
      const desireLabel =
        typeof row.desireLabel === "string" ? row.desireLabel : "";
      const prev = byDate.get(row.date);
      if (!prev) {
        byDate.set(row.date, {
          date: row.date,
          studyMinutes,
          unlockedMinutes,
          desireLabel,
        });
        continue;
      }
      byDate.set(row.date, {
        date: row.date,
        studyMinutes: Math.max(prev.studyMinutes, studyMinutes),
        unlockedMinutes: Math.max(prev.unlockedMinutes, unlockedMinutes),
        desireLabel: prev.desireLabel || desireLabel,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
}
