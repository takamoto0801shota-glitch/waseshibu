import { getI18nLocale, translate } from "@/lib/i18n";
import {
  scheduleServerPushBatch,
  type SchedulePushItem,
} from "@/lib/push/client";

const GROUP = "study-abandon-pickup";

/** 既存 /api/push/schedule-batch 経路で1通予約（基盤変更なし） */
export async function scheduleStudyAbandonPickupPush(opts: {
  fireAt: number;
  returnUrl?: string;
  periodKey: string;
}): Promise<boolean> {
  const locale = getI18nLocale();
  const title = translate("push.studyAbandonTitle", undefined, locale);
  const body = translate("push.studyAbandonBody", undefined, locale);
  const item: SchedulePushItem = {
    kind: "study_abandon_pickup",
    groupKey: GROUP,
    dedupeKey: `${GROUP}:${opts.periodKey}`,
    fireAt: opts.fireAt,
    title,
    body,
    url: opts.returnUrl ?? "/session",
  };
  const batch = await scheduleServerPushBatch([item]);
  return batch.ok === true;
}
