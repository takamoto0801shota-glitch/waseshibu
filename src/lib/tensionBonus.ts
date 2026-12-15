/** テンション由来の先頭フリータイム枠（ロードマップ・セッション共通 ID） */
export const TENSION_BONUS_STEP_ID = "tension-bonus-reward";

export function isTensionBonusBlockId(id: string): boolean {
  return id === TENSION_BONUS_STEP_ID;
}
