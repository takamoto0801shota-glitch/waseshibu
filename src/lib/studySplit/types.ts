/** 勉強中の区切り1行（あと何分＋教科） */
export type StudySplitRow = {
  id: string;
  /** いまから何分後に区切るか（UI表示・入力用。1〜600） */
  minutesFromNow: number;
  /**
   * 予約発火の絶対時刻（ms）。保存時に確定。
   * 再オープン時はここから「あと何分」を再計算する。
   */
  fireAtMs: number;
  /** 既存科目 id。自由入力のみのときは null */
  subjectId: string | null;
  /** 自由入力の教科名（subjectId があるときも補足可） */
  customSubject: string;
};

export type StudySplitSessionState = {
  userId: string;
  /** 紐づく勉強セッション開始時刻（studyingStartedAt） */
  sessionStartedAt: number;
  rows: StudySplitRow[];
  updatedAt: number;
};
