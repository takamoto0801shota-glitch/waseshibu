import {
  getLadderFiveMinuteMessage,
  getLadderFiveMinuteBackupMessage,
  getLadderThreeMinuteMessage,
  getLadderThreeMinuteSoftMessage,
  getLadderOneMinuteMessage,
  getLadderOneMinuteSoftMessage,
  getLadderThirtySecondsMessage,
  getLadderStartMessage,
  getLadderStartSoftMessage,
} from "./studyStartLadderMessages";
import { getI18nLocale, translate } from "@/lib/i18n";
import {
  buildCrisisStageMessage,
  getStableCrisisStageMessage,
  type CrisisStage,
} from "./crisisMessages";
import { pickRandomVariant } from "./pickMessageVariant";

/** 5分前 — 予約・普通共通（短 lead 時は「3分後」タイトル） */
export function getStudyPickup5minMessage(options?: {
  shortFreeTime?: boolean;
}) {
  return getLadderFiveMinuteMessage(options);
}

/** 5分前 backup — 別タイトル・別本文 */
export function getStudyPickup5minBackupMessage() {
  return getLadderFiveMinuteBackupMessage();
}

/** 3分前 — 予約・普通共通 */
export function getStudyPickup3minMessage() {
  return getLadderThreeMinuteMessage();
}

/** 3分前 soft — 予約・普通共通 */
export function getStudyPickup3minSoftMessage() {
  return getLadderThreeMinuteSoftMessage();
}

/** 1分半 — 予約・普通共通 */
export function getStudyPickup1minMessage() {
  return getLadderOneMinuteMessage();
}

/** 1分半 soft — 本命と同文 */
export function getStudyPickup1minSoftMessage() {
  return getLadderOneMinuteSoftMessage();
}

/** 45秒枠 — 予約・普通共通 */
export function getStudyPickup30sMessage() {
  return getLadderThirtySecondsMessage();
}

/** 開始ちょうど — 予約・普通共通 */
export function getStudyPickupMessage() {
  return getLadderStartMessage();
}

/** 開始ちょうど soft — 予約・普通共通 */
export function getStudyPickupStartSoftMessage() {
  return getLadderStartSoftMessage();
}

/** お迎え危機 — 通常の戻れない危機と同じステージ文言（本命/backup でロック） */
export function buildStudyPickupCrisisMessage(
  stage: CrisisStage = 1,
  eventLockKey?: string
): {
  title: string;
  body: string;
} {
  const built = eventLockKey
    ? getStableCrisisStageMessage(stage, eventLockKey)
    : buildCrisisStageMessage(stage);
  return { title: built.title, body: built.body };
}

export const STUDY_PICKUP_PRAISE_KEYS = [
  "studyPickup.praiseOnTime1",
  "studyPickup.praiseOnTime2",
  "studyPickup.praiseOnTime3",
] as const;

export type StudyPickupPraiseKey = (typeof STUDY_PICKUP_PRAISE_KEYS)[number];

const STUDY_PICKUP_PRAISE_VARIANT_GROUP = "study-pickup-praise-on-time";

/** お迎えから勉強を始められたときの肯定通知（時間通り・延長後とも） */
export function buildStudyPickupOnTimePraiseMessage(): {
  title: string;
  body: string;
  messageKey: StudyPickupPraiseKey;
} {
  const locale = getI18nLocale();
  const key = pickRandomVariant(
    STUDY_PICKUP_PRAISE_KEYS,
    STUDY_PICKUP_PRAISE_VARIANT_GROUP
  );
  return {
    title: translate("studyPickup.praiseOnTimeTitle", undefined, locale),
    body: translate(key, undefined, locale),
    messageKey: key,
  };
}
