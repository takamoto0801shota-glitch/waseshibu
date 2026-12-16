/** 1画面に収める実用上限（圧縮でノードが潰れない範囲） */
export const STUDY_SPLIT_MAX_ROWS = 8;

/** デフォルトの勉強ブロック長さ（分） */
export const STUDY_SPLIT_DEFAULT_MINUTES = 40;

/** デフォルトの休憩ブロック長さ（分） */
export const STUDY_SPLIT_DEFAULT_BREAK_MINUTES = 10;

export const STUDY_SPLIT_MIN_MINUTES = 1;
export const STUDY_SPLIT_MAX_MINUTES = 600;

/** 前のブロック終了（先頭はセッション開始）からの空き時間の上限（分） */
export const STUDY_SPLIT_MAX_GAP_MINUTES = 60;

/** 予定表全体で許す空き時間の合計上限（分）。画面に収めるための上限 */
export const STUDY_SPLIT_MAX_TOTAL_GAP_MINUTES = 90;

/** 予定表UIで空き時間 1分あたりに割り当てる高さ（px）。ドラッグ量→分の換算にも使う */
export const STUDY_SPLIT_GAP_PX_PER_MINUTE = 2;

/** ドラッグ離し時、この px 以内のずれは空き調整にしない（入れ替え時の誤差で隙間を作らない） */
export const STUDY_SPLIT_GAP_DEAD_ZONE_PX = 10;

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
