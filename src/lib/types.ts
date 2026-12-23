import type { StudyTension } from "./studyTension";
import type { CosmosProgress } from "./cosmos/types";
import type { AfterTaskRow } from "./breakAfterTasks";
import type { StudyPickupReservation } from "./studyPickup";

export type StudyMode = "light" | "self_study" | "serious" | "top_grade";

/** Version4 勉強中の計り方 */
export type StudyTimingMode = "elapsed" | "timer";

export const MODE_LABELS: Record<StudyMode, string> = {
  light: "軽めモード",
  self_study: "自習モード",
  serious: "本気モード",
  top_grade: "学年一位モード",
};

/** @deprecated プラン内の勉強目標のフォールバック用 */
export const DEFAULT_STUDY_MINUTES = 90;
/** @deprecated プラン内の自由時間フォールバック用 */
export const DEFAULT_REWARD_MINUTES = 30;
/** ホーム画面「今日の時間」のデフォルト（旧 90+30 分） */
export const DEFAULT_TOTAL_MINUTES =
  DEFAULT_STUDY_MINUTES + DEFAULT_REWARD_MINUTES;

/** 自由時間未設定時のデフォルト比率（勉強:自由 = 2:1） */
export const DEFAULT_STUDY_REWARD_RATIO = { study: 2, reward: 1 } as const;

export function defaultRewardMinutesFromStudy(studyMinutes: number): number {
  const { study, reward } = DEFAULT_STUDY_REWARD_RATIO;
  return Math.max(5, Math.round((studyMinutes / study) * reward));
}

/** モードごとの勉強:自由の目標比率 */
export const MODE_STUDY_REWARD_RATIO: Record<
  StudyMode,
  { study: number; reward: number }
> = {
  light: { study: 5, reward: 1 },
  self_study: { study: 6, reward: 1 },
  serious: { study: 7, reward: 1 },
  top_grade: { study: 8, reward: 1 },
};

/** 開始リズム（比率に基づくキリのいい交互時間） */
export const MODE_BASELINE: Record<
  StudyMode,
  { studyMinutes: number; rewardMinutes: number }
> = {
  light: { studyMinutes: 30, rewardMinutes: 10 },
  self_study: { studyMinutes: 40, rewardMinutes: 10 },
  serious: { studyMinutes: 50, rewardMinutes: 10 },
  top_grade: { studyMinutes: 60, rewardMinutes: 10 },
};

/** @deprecated MODE_BASELINE を使用 */
export const MODE_CYCLE = MODE_BASELINE;

export const MODE_HINTS: Record<StudyMode, string> = {
  light: "勉強:自由 ≈ 5:1",
  self_study: "勉強:自由 ≈ 6:1",
  serious: "勉強:自由 ≈ 7:1",
  top_grade: "勉強:自由 ≈ 8:1",
};

export type { StudyTension } from "./studyTension";

export type SessionPhase = "study" | "reward";

export interface RhythmState {
  studyMinutes: number;
  rewardMinutes: number;
  consecutiveTough: number;
}

export type BlockType = "study" | "reward";

export interface SubjectConfig {
  id: string;
  name: string;
  units: string[];
  strength: "strong" | "normal" | "weak";
}

export type CourseTrack = "arts" | "science";

export interface UserDesire {
  id: string;
  label: string;
}

export interface SessionLogEntry {
  id: string;
  type: BlockType;
  label: string;
  durationMinutes: number;
}

export interface UserProfile {
  /** 年齢（初期設定） */
  age: number | null;
  /** @deprecated 旧学年。新規は age を使用 */
  grade: string;
  courseTrack: CourseTrack;
  desires: UserDesire[];
  subjects: SubjectConfig[];
  testDate: string;
  mode: StudyMode;
  onboardingComplete: boolean;
}

export interface ScheduleBlock {
  id: string;
  type: BlockType;
  label: string;
  subjectId?: string;
  cycleIndex?: number;
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
  /** 連続フリータイム統合時：テンション由来の分（今日の時間外） */
  tensionPortionMinutes?: number;
  /** 連続フリータイム統合時：プラン内フリータイムの分 */
  rewardPortionMinutes?: number;
}

export type RoadmapStepStatus = "done" | "current" | "upcoming";

export interface RoadmapStep {
  id: string;
  type: BlockType | "goal" | "checkpoint";
  label: string;
  status: RoadmapStepStatus;
  minutes?: number;
}

export interface DailyPlan {
  mode: StudyMode;
  /** テンションに基づく勉強↔休憩のスケジュール計算用（未設定時は mode） */
  rhythmScheduleMode?: StudyMode;
  targetStudyMinutes: number;
  targetRewardMinutes: number;
  rhythm: RhythmState;
  log: SessionLogEntry[];
  studyDoneMinutes: number;
  rewardDoneMinutes: number;
  sessionCount: number;
  todaySubjectIds?: string[];
  /** 嫌系テンションで科目を後から決める（明示選択） */
  subjectsDeferred?: boolean;
  coachMessage?: string;
  roadmapSteps?: RoadmapStep[];
  /** 今日の時間に含まないテンション由来のフリータイム（分） */
  tensionBonusMinutes?: number;
  tensionBonusDoneMinutes?: number;
  /** 時間指定なし（サイクル制）セッション */
  openEnded?: boolean;
  /** ユーザーが「終了」した時間指定なしセッション */
  openEndedFinished?: boolean;
  /** とりあえずはじめる時のテンション（段階的な勉強時間用） */
  studyTension?: StudyTension | null;
  /** @deprecated 未使用（段階的上昇はセッション全体で1回のみ） */
  openEndedRampStudyOffset?: number;
  /** ホームでユーザーが選んだ今日の合計時間（表示用。プラン目標とは別） */
  userSelectedTotalMinutes?: number;
  /** 先に休むルートで、勉強セットアップ前の特別フリータイム専用プラン */
  pendingStudySetup?: boolean;
  /** Version4: 勉強中（タイマーなし）セッション */
  v4Studying?: boolean;
  /** Version4: ユーザーが「今日はここまで」で終了 */
  v4Finished?: boolean;
}

/** @deprecated DailyPlan を使用 */
export interface StudyCycle {
  id: string;
  studyLabel: string;
  studyMinutes: number;
  rewardLabel: string;
  rewardMinutes: number;
  subjectId?: string;
}

/** @deprecated DailyPlan を使用 */
export interface DailySchedule {
  blocks: ScheduleBlock[];
  cycles: StudyCycle[];
  totalMinutes: number;
  totalStudyMinutes: number;
  totalRewardMinutes: number;
  mode: StudyMode;
}

export interface DailyRecord {
  date: string;
  studyMinutes: number;
  unlockedMinutes: number;
  desireLabel: string;
}

/** Supabase Auth ユーザー情報 */
export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
}

/** クラウド保存用アプリ状態 */
export interface CloudAppState {
  /** 初期設定完了の永久ロック（ISO日時。明示リセット時のみ削除） */
  setupLockedAt?: string | null;
  profile: UserProfile;
  todayMinutes: number;
  /** ホームでユーザーが入力・確定した今日の合計時間 */
  userSelectedTodayTotalMinutes?: number;
  todayRewardMinutes: number;
  todayStudyTension: StudyTension | null;
  todaySubjectIds: string[];
  subjectsDeferred?: boolean;
  plan: DailyPlan | null;
  dailyRecords: DailyRecord[];
  /** 「始めた」記録。分数は持たない。同期でも id 単位で残す */
  studyStarts?: import("@/lib/studyStarts").StudyStart[];
  /** 終了時のできた／途中／できなかった＋一言（ローカル＋app_state） */
  sessionReflections?: import("@/lib/sessionReflection").SessionReflection[];
  /** 終了直後の振り返り待ち（永続化しない一時フラグ） */
  awaitingSessionReflection?: boolean;
  currentBlock: ScheduleBlock | null;
  sessionPhase: SessionPhase | null;
  remainingSeconds?: number;
  isRunning?: boolean;
  /** 壁時計ベースのタイマー終了時刻（ms） */
  timerEndsAt?: number | null;
  routeExtensionSession?: boolean;
  /** Version4: 勉強中（タイマーなし） */
  isStudying?: boolean;
  studyingStartedAt?: number | null;
  studyingElapsedSeconds?: number;
  /** Version4: 経過時間 / タイマー */
  studyTimingMode?: StudyTimingMode | null;
  studyTimerDurationMinutes?: number | null;
  studyTimerRemainingSeconds?: number | null;
  studyTimerEndsAt?: number | null;
  studyTimerEnded?: boolean;
  restFirstPath?: boolean;
  restFirstSpecialFreeTimeOnly?: boolean;
  freeTimeAwaitingContinue?: boolean;
  freeTimeCompletedMinutes?: number;
  freeTimeContinueMode?: "study-setup" | "resume-study" | null;
  restFirstExtensionActive?: boolean;
  /** 完了画面からの延長回数 */
  freeTimeExtensionCount?: number;
  /** 宇宙・惑星進捗 */
  cosmos?: CosmosProgress;
  /** 勉強終了クロージング用リワード（未消費時に再生） */
  pendingStudyCompletionReward?: import("@/lib/cosmos/studyCompletionReward").StudyCompletionReward | null;
  /** 先行お迎え（1回限り） */
  studyPickup?: StudyPickupReservation | null;
  /** 先行お迎えの勉強内容 */
  studyPickupTasks?: AfterTaskRow[];
  /**
   * Slice 3: 直近の成功予約（時刻＋内容）。ホーム戻りで tasks を消しても残す。
   * 新Pushなし。デフォルト提案専用。
   */
  studyBookingMemory?: import("@/lib/studyBookingMemory").StudyBookingMemory | null;
  /** 予約時刻到来後、開始待ち */
  studyPickupAwaitingContinue?: boolean;
  /** セッション保存の最終時刻（ms）。マージ時に新しい方を優先 */
  sessionSavedAt?: number;
}
