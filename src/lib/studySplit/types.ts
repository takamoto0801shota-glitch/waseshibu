/** 勉強行 or 休憩行 */
export type StudySplitKind = "study" | "break";

/** 勉強中の予定1行（ブロック長さ＋教科／休憩） */
export type StudySplitRow = {
  id: string;
  /** このブロックの長さ（分。1〜600） */
  durationMinutes: number;
  /**
   * このブロック開始の絶対時刻（ms）。
   * sessionStartedAt + 先行行の duration 累積。保存・通知時に確定。
   */
  fireAtMs: number;
  /** study = 教科、break = 休憩。未指定の保存データは study 扱い */
  kind: StudySplitKind;
  /** 既存科目 id。自由入力のみ／休憩のときは null */
  subjectId: string | null;
  /** 自由入力の教科名。休憩では空 */
  customSubject: string;
};

export type StudySplitSessionState = {
  userId: string;
  /** 紐づく勉強セッション開始時刻（studyingStartedAt） */
  sessionStartedAt: number;
  rows: StudySplitRow[];
  updatedAt: number;
};
