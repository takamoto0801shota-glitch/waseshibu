/**
 * ホームの自由メモ。予約・勉強内容・ゲストのアプリ永続化とは別。
 * 同じ端末の localStorage に残す。
 */

export const HOME_MEMO_STORAGE_KEY = "astrofocus_home_memo_v1";

export type HomeMemo = {
  text: string;
  drawing: string | null;
};

const EMPTY_MEMO: HomeMemo = { text: "", drawing: null };

function isDrawingDataUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("data:image/");
}

export function normalizeHomeMemo(raw: unknown): HomeMemo {
  if (!raw || typeof raw !== "object") return { ...EMPTY_MEMO };
  const row = raw as Record<string, unknown>;
  return {
    text: typeof row.text === "string" ? row.text : "",
    drawing: isDrawingDataUrl(row.drawing) ? row.drawing : null,
  };
}

export function loadHomeMemo(): HomeMemo {
  if (typeof window === "undefined") return { ...EMPTY_MEMO };
  try {
    const raw = window.localStorage.getItem(HOME_MEMO_STORAGE_KEY);
    if (!raw) return { ...EMPTY_MEMO };
    return normalizeHomeMemo(JSON.parse(raw) as unknown);
  } catch {
    return { ...EMPTY_MEMO };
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
