/** 1画面に収める実用上限（圧縮でノードが潰れない範囲） */
export const STUDY_SPLIT_MAX_ROWS = 8;

/** デフォルトの最初の区切り（分後） */
export const STUDY_SPLIT_DEFAULT_MINUTES = 40;

export const STUDY_SPLIT_MIN_MINUTES = 1;
export const STUDY_SPLIT_MAX_MINUTES = 600;

/**
 * Capacitor LocalNotifications 用の安定 ID 帯。
 * Push / 他ローカル予約と衝突しないよう 91xxx を専有。
 */
export const STUDY_SPLIT_LOCAL_ID_BASE = 91_001;

export const STUDY_SPLIT_STORAGE_KEY = "astrofocus_study_splits_v1";
