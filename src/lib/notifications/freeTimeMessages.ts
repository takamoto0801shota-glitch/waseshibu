/**
 * ホーム「勉強中にひと休憩」ラダー — notification.breakLadder*（予約 ladder* とは分離）
 */
export {
  getBreakLadderFiveMinuteMessage as getFreeTimeFiveMinuteMessage,
  getBreakLadderFiveMinuteBackupMessage as getFreeTimeFiveMinuteBackupMessage,
  getBreakLadderThreeMinuteMessage as getFreeTimeThreeMinuteMessage,
  getBreakLadderThreeMinuteSoftMessage as getFreeTimeThreeMinuteSoftMessage,
  getBreakLadderThirtySecondsMessage as getFreeTimeThirtySecondsMessage,
  getBreakLadderStartMessage as pickFreeTimeEndMessage,
  getBreakLadderStartSoftMessage as getFreeTimeEndSoftMessage,
} from "./breakStartLadderMessages";