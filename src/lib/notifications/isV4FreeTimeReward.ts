import { isTensionBonusBlockId } from "@/lib/tensionBonus";
import { DailyPlan, ScheduleBlock } from "@/lib/types";

/** Version4 の自由時間タイマーか（レガシーロードマップ報酬は除外） */
export function isV4FreeTimeRewardBlock(state: {
  currentBlock: ScheduleBlock | null;
  plan: DailyPlan | null;
  restFirstSpecialFreeTimeOnly: boolean;
  restFirstExtensionActive: boolean;
  /** 先に休むルート（特別フリータイム／延長） */
  restFirstPath?: boolean;
}): boolean {
  const block = state.currentBlock;
  if (!block || block.type !== "reward") return false;

  // 入口1: 先に休む・特別フリータイム / 延長
  if (state.restFirstSpecialFreeTimeOnly || state.restFirstExtensionActive) {
    return true;
  }
  // 入口2: 先に休むルート上の報酬（tension-bonus 含む）
  if (state.restFirstPath) return true;
  // 入口3: 勉強中フリータイム（enterFreeTime → v4Studying + v4-free-*）
  if (state.plan?.v4Studying) return true;
  if (block.id.startsWith("v4-free")) return true;
  // 入口4: 特別フリータイム本体（フラグ欠損時の保険）
  if (isTensionBonusBlockId(block.id)) return true;

  return false;
}
