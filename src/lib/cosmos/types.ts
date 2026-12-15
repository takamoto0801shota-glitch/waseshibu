/** 太陽系ボディ ID（太陽含む） */
export type CelestialId =
  | "sun"
  | "mercury"
  | "venus"
  | "earth"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

export type PlanetId = Exclude<CelestialId, "sun">;

/** 進化・形成の見た目段階（進捗%から導出・4段階） */
export type FormationStage =
  | "rock" // 0–29%: 塵と岩石
  | "atmosphere" // 30–59%: 大気の形成
  | "ocean" // 60–89%: 海洋・コア／輪の芽生え
  | "complete"; // 90–100%: 完全体・生命の誕生

export interface CelestialBodyDef {
  id: CelestialId;
  /** 地球=1 の直径比（ほぼ実寸） */
  diameterRatio: number;
  /** 軌道モード用の表示サイズ係数（見やすさ優先） */
  orbitDisplayScale: number;
  /** 完成に必要な勉強秒 */
  targetSeconds: number;
  /** 軌道順（太陽=0） */
  orbitIndex: number;
  /** 固有色パレット */
  palette: {
    core: string;
    mantle: string;
    crust: string;
    ocean: string;
    atmosphere: string;
    highlight: string;
    ring?: string;
  };
}

export interface BodyProgress {
  /** この天体に投入した勉強秒 */
  investedSeconds: number;
  completedAt: string | null;
}

export interface CosmosProgress {
  /** 確定済み累計勉強秒（セッション終了時に加算） */
  committedStudySeconds: number;
  bodies: Record<CelestialId, BodyProgress>;
  /** 太陽完成後にユーザーが選んだ進行中の惑星。未選択・太陽未完成時は null */
  activePlanetId: PlanetId | null;
  bigBangSeenAt: string | null;
  sunActivatedAt: string | null;
}

export const CELESTIAL_ORDER: CelestialId[] = [
  "sun",
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
];

export const PLANET_ORDER: PlanetId[] = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
];

/** 太陽: 2時間。惑星は指定時間で完成 */
export const CELESTIAL_DEFS: Record<CelestialId, CelestialBodyDef> = {
  sun: {
    id: "sun",
    diameterRatio: 109,
    orbitDisplayScale: 1.35,
    targetSeconds: 2 * 60 * 60,
    orbitIndex: 0,
    palette: {
      core: "#fff6d0",
      mantle: "#ffcc33",
      crust: "#ff8c1a",
      ocean: "#ffb347",
      atmosphere: "#ffe08a",
      highlight: "#ffffff",
    },
  },
  mercury: {
    id: "mercury",
    diameterRatio: 0.38,
    orbitDisplayScale: 0.72,
    targetSeconds: 2 * 60 * 60,
    orbitIndex: 1,
    palette: {
      core: "#8a8680",
      mantle: "#6e6a64",
      crust: "#9a9590",
      ocean: "#5c5854",
      atmosphere: "#c4bfb8",
      highlight: "#d8d4ce",
    },
  },
  venus: {
    id: "venus",
    diameterRatio: 0.95,
    orbitDisplayScale: 0.88,
    targetSeconds: 3 * 60 * 60,
    orbitIndex: 2,
    palette: {
      core: "#c4a35a",
      mantle: "#e8c878",
      crust: "#d4b56a",
      ocean: "#b8954a",
      atmosphere: "#f5e6b8",
      highlight: "#fff4d4",
    },
  },
  earth: {
    id: "earth",
    diameterRatio: 1,
    orbitDisplayScale: 0.92,
    targetSeconds: 5 * 60 * 60,
    orbitIndex: 3,
    palette: {
      core: "#2a6b4e",
      mantle: "#3d8f6a",
      crust: "#c2a878",
      ocean: "#2e6bb3",
      atmosphere: "#a8d4f0",
      highlight: "#e8f4ff",
    },
  },
  mars: {
    id: "mars",
    diameterRatio: 0.53,
    orbitDisplayScale: 0.78,
    targetSeconds: 3 * 60 * 60,
    orbitIndex: 4,
    palette: {
      core: "#8b3a2a",
      mantle: "#c45c3a",
      crust: "#d4784a",
      ocean: "#5a3a2a",
      atmosphere: "#e8a888",
      highlight: "#ffd4b8",
    },
  },
  jupiter: {
    id: "jupiter",
    diameterRatio: 11.2,
    orbitDisplayScale: 1.28,
    targetSeconds: 7 * 60 * 60,
    orbitIndex: 5,
    palette: {
      core: "#c49a6c",
      mantle: "#e8c49a",
      crust: "#d4a878",
      ocean: "#b87848",
      atmosphere: "#f0dcc0",
      highlight: "#fff0dc",
      ring: "#d4b898",
    },
  },
  saturn: {
    id: "saturn",
    diameterRatio: 9.45,
    orbitDisplayScale: 1.18,
    targetSeconds: 9 * 60 * 60,
    orbitIndex: 6,
    palette: {
      core: "#d4c49a",
      mantle: "#e8dcb0",
      crust: "#c8b878",
      ocean: "#b8a868",
      atmosphere: "#f5ecd0",
      highlight: "#fff8e8",
      ring: "#d8c8a0",
    },
  },
  uranus: {
    id: "uranus",
    diameterRatio: 4.0,
    orbitDisplayScale: 1.05,
    targetSeconds: 6 * 60 * 60,
    orbitIndex: 7,
    palette: {
      core: "#6ab8c4",
      mantle: "#8ad4dc",
      crust: "#5aa8b4",
      ocean: "#4a98a8",
      atmosphere: "#c8f0f4",
      highlight: "#e8ffff",
      ring: "#a8d0d8",
    },
  },
  neptune: {
    id: "neptune",
    diameterRatio: 3.88,
    orbitDisplayScale: 1.02,
    targetSeconds: 5 * 60 * 60,
    orbitIndex: 8,
    palette: {
      core: "#2a4a9a",
      mantle: "#3a6ab8",
      crust: "#2a5aa8",
      ocean: "#1a3a7a",
      atmosphere: "#6a9ad4",
      highlight: "#a8c8f0",
    },
  },
};

export function defaultBodyProgress(): BodyProgress {
  return { investedSeconds: 0, completedAt: null };
}

export function defaultCosmosProgress(): CosmosProgress {
  const bodies = {} as Record<CelestialId, BodyProgress>;
  for (const id of CELESTIAL_ORDER) {
    bodies[id] = defaultBodyProgress();
  }
  return {
    committedStudySeconds: 0,
    bodies,
    activePlanetId: null,
    bigBangSeenAt: null,
    sunActivatedAt: null,
  };
}

export function isPlanetId(id: string): id is PlanetId {
  return (PLANET_ORDER as string[]).includes(id);
}

export function isCelestialId(id: string): id is CelestialId {
  return (CELESTIAL_ORDER as string[]).includes(id);
}
