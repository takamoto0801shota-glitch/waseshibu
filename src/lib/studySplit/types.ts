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
  /**
   * 前のブロック終了（先頭行はセッション開始）から、このブロック開始までの空き（分）。
   * 未指定・0 は従来どおり隙間なし。バーを時間軸上でずらして置くための値。
   */
  gapBeforeMinutes?: number;
  /** study = 教科、break = 休憩。未指定の保存データは study 扱い */
  kind: StudySplitKind;
  /** 既存科目 id。自由入力のみ／休憩のときは null */
  subjectId: string | null;
  /** 自由入力の教科名。休憩では空 */
  customSubject: string;
};

/**
 * カスタム予定表の永続化。
 * 寿命は勉強内容（studyPickupTasks）と同じ:
 * - セッション非依存（ホームでも保存できる）
 * - 明示ホーム戻りでクリア（予約待ち中は残す）
 * - 時間ベース TTL なし
 */
export type StudySplitSessionState = {
  userId: string;
  /**
   * 最後に fireAt／ローカル通知を当てた勉強セッション開始時刻。
   * ホームでプランだけ保存したときは null。
   */
  sessionStartedAt: number | null;
  rows: StudySplitRow[];
  updatedAt: number;
};
