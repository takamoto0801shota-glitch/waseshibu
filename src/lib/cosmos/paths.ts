import {
  COSMOS_UI_ENABLED,
  RECORDS_COSMOS_ENABLED,
} from "@/lib/cosmos/uiEnabled";

/** 本線の太陽系マップ */
export const COSMOS_MAP_PATH = "/cosmos";

/** 記録タブ経由の太陽系マップ */
export const RECORDS_COSMOS_MAP_PATH = "/records/cosmos";

/** 太陽系図画面（ナビは「←戻る」、メニュー非表示） */
export function isCosmosMapPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === COSMOS_MAP_PATH ||
    pathname.startsWith(`${COSMOS_MAP_PATH}/`) ||
    pathname === RECORDS_COSMOS_MAP_PATH ||
    pathname.startsWith(`${RECORDS_COSMOS_MAP_PATH}/`)
  );
}

/** 惑星タップ先。既存宇宙 UI 優先、なければ記録用マップ */
export function resolveCosmosMapHref(): string {
  if (COSMOS_UI_ENABLED) return COSMOS_MAP_PATH;
  if (RECORDS_COSMOS_ENABLED) return RECORDS_COSMOS_MAP_PATH;
  return COSMOS_MAP_PATH;
}
