/**
 * ホームの自由メモ。予約・勉強内容・ゲストのアプリ永続化とは別。
 * 同じ端末の localStorage に残す。
 */

export const HOME_MEMO_STORAGE_KEY = "astrofocus_home_memo_v1";

export type HomeMemoListBlock = {
  id: string;
  type: "list";
  items: string[];
};

export type HomeMemoDueBlock = {
  id: string;
  type: "due";
  title: string;
  dueAt: string;
  x: number;
  y: number;
};

export type HomeMemoBlock = HomeMemoListBlock | HomeMemoDueBlock;

export type HomeMemo = {
  text: string;
  drawing: string | null;
  blocks: HomeMemoBlock[];
};

const EMPTY_MEMO: HomeMemo = { text: "", drawing: null, blocks: [] };
const MAX_BLOCKS = 20;
const MAX_LIST_ITEMS = 40;

function isDrawingDataUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("data:image/");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function toDueDate(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2})?$/.exec(value);
  return match ? match[1] : null;
}

function isDueAt(value: unknown): value is string {
  return typeof value === "string" && toDueDate(value) != null;
}

function clampPercent(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(96, Math.max(0, value));
}

function newBlockId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `m${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeBlock(raw: unknown): HomeMemoBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === "string" && row.id ? row.id : newBlockId();
  if (row.type === "list") {
    const items = Array.isArray(row.items)
      ? row.items
          .filter((item): item is string => typeof item === "string")
          .slice(0, MAX_LIST_ITEMS)
      : [];
    return { id, type: "list", items: items.length > 0 ? items : [""] };
  }
  if (row.type === "due" && isDueAt(row.dueAt)) {
    return {
      id,
      type: "due",
      title: typeof row.title === "string" ? row.title : "",
      dueAt: toDueDate(row.dueAt) ?? row.dueAt,
      x: clampPercent(row.x, 58),
      y: clampPercent(row.y, 62),
    };
  }
  return null;
}

export function defaultDueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseLocalDate(value: string): Date | null {
  const dueDate = toDueDate(value);
  if (!dueDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function createHomeMemoListBlock(): HomeMemoListBlock {
  return { id: newBlockId(), type: "list", items: [""] };
}

export function createHomeMemoDueBlock(
  dueAt = defaultDueDate(),
  position?: { x: number; y: number }
): HomeMemoDueBlock {
  return {
    id: newBlockId(),
    type: "due",
    title: "",
    dueAt,
    x: clampPercent(position?.x, 58),
    y: clampPercent(position?.y, 62),
  };
}

export function normalizeHomeMemo(raw: unknown): HomeMemo {
  if (!raw || typeof raw !== "object") return { ...EMPTY_MEMO, blocks: [] };
  const row = raw as Record<string, unknown>;
  const blocks = Array.isArray(row.blocks)
    ? row.blocks
        .map(normalizeBlock)
        .filter((block): block is HomeMemoBlock => block != null)
        .slice(0, MAX_BLOCKS)
    : [];
  return {
    text: typeof row.text === "string" ? row.text : "",
    drawing: isDrawingDataUrl(row.drawing) ? row.drawing : null,
    blocks,
  };
}

export function loadHomeMemo(): HomeMemo {
  if (typeof window === "undefined") return { ...EMPTY_MEMO, blocks: [] };
  try {
    const raw = window.localStorage.getItem(HOME_MEMO_STORAGE_KEY);
    if (!raw) return { ...EMPTY_MEMO, blocks: [] };
    return normalizeHomeMemo(JSON.parse(raw) as unknown);
  } catch {
    return { ...EMPTY_MEMO, blocks: [] };
  }
}

export function saveHomeMemo(memo: HomeMemo): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      HOME_MEMO_STORAGE_KEY,
      JSON.stringify(normalizeHomeMemo(memo))
    );
  } catch {
    /* private mode / quota */
  }
}
