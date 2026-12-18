/**
 * 普通の休憩ラダー — 予約と同じ studyStartLadderMessages を使う
 */
export {
  getLadderFiveMinuteMessage as getFreeTimeFiveMinuteMessage,
  getLadderFiveMinuteBackupMessage as getFreeTimeFiveMinuteBackupMessage,
  getLadderThreeMinuteMessage as getFreeTimeThreeMinuteMessage,
  getLadderThreeMinuteSoftMessage as getFreeTimeThreeMinuteSoftMessage,
  getLadderThirtySecondsMessage as getFreeTimeThirtySecondsMessage,
  getLadderStartMessage as pickFreeTimeEndMessage,
  getLadderStartSoftMessage as getFreeTimeEndSoftMessage,
} from "./studyStartLadderMessages";
