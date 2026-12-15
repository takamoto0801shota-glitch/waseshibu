/** 1画面に収める実用上限（圧縮でノードが潰れない範囲） */
export const STUDY_SPLIT_MAX_ROWS = 8;

/** セッションタイマー上「このあと」に出す未完了予定の最大件数 */
export const STUDY_SPLIT_LIVE_RAIL_MAX_VISIBLE = 2;

/** デフォルトの勉強ブロック長さ（分） */
export const STUDY_SPLIT_DEFAULT_MINUTES = 40;

/** デフォルトの休憩ブロック長さ（分） */
export const STUDY_SPLIT_DEFAULT_BREAK_MINUTES = 10;

export const STUDY_SPLIT_MIN_MINUTES = 1;
export const STUDY_SPLIT_MAX_MINUTES = 600;

/** 長押しで並べ替え開始までの待ち（ms）— 滑らかさ優先で短め */
export const STUDY_SPLIT_LONG_PRESS_MS = 140;

/**
 * 長押し待ち中の許容ブレ（px）。
 * 上下の小さな動きでは解除せず、武装後すぐ追従できるように余裕を持たせる。
 */
export const STUDY_SPLIT_LONG_PRESS_MOVE_PX = 36;

/**
 * Capacitor LocalNotifications 用の安定 ID 帯。
 * Push / 他ローカル予約と衝突しないよう 91xxx を専有。
 */
export const STUDY_SPLIT_LOCAL_ID_BASE = 91_001;

export const STUDY_SPLIT_STORAGE_KEY = "astrofocus_study_splits_v1";
