"use client";

import { create } from "zustand";
import { todayStrJST } from "@/lib/dateUtils";
import { normalizeAge } from "@/lib/age";
import { clearIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { withStableProfile } from "@/lib/onboardingGate";
import { mergeDailyRecordsPreferMax } from "@/lib/progressPersist";
import {
  mergeStudyStartsById,
  type StudyStart,
} from "@/lib/studyStarts";
import {
  clampSessionNote,
  createSessionReflectionId,
  mergeSessionReflectionsPreferNewest,
  type SessionOutcome,
  type SessionReflection,
} from "@/lib/sessionReflection";
import {
  buildStudyBookingMemory,
  type StudyBookingMemory,
} from "@/lib/studyBookingMemory";
import { defaultProfile } from "@/lib/userData";
import { MERGED_REWARD_STEP_ID } from "@/lib/roadmapPlanner";
import {
  applyStudyTensionToPlan,
  isTensionBonusBlockId,
} from "@/lib/studyTension";
import {
  createDailyPlanFromTotal,
  getRemainingRewardMinutes,
  isPlanComplete,
} from "@/lib/planGenerator";
import { logEntryFromBlock } from "@/lib/rhythmCoach";
import {
  createNextRewardBlock,
  createNextStudyBlock,
  createPreStudyRewardBlock,
  createTensionBonusRewardBlock,
  resolveSessionStartBlock,
} from "@/lib/sessionSchedule";
import {
  createOpenEndedDailyPlan,
  applyOpenEndedRampRhythm,
  extendOpenEndedCycle,
  finalizeOpenEndedPlan,
  shouldExtendOpenEndedCycle,
} from "@/lib/openEndedPlan";
import {
  alignPlanFromRoadmapSteps,
  alignPlanTargetsWithFilter,
} from "@/lib/scheduleTotals";
import { syncPlanAndBlockForTodaySubjects } from "@/lib/subjectSelectionSync";
import { isAverseTension } from "@/lib/todaySubjects";
import { updateRoadmapStepMinutes as patchRoadmapStepMinutes } from "@/lib/roadmapEdit";
import {
  applyTensionBonusMinutesToBlock,
  applyTensionBonusMinutesToPlan,
} from "@/lib/tensionBonusEdit";
import {
  buildTimerEndsAt,
  reconcileSessionTimer,
} from "@/lib/sessionTimer";
import {
  createExtensionStudyBlock,
  extendDailyPlan,
  ROUTE_EXTENSION_MINUTES,
} from "@/lib/routeExtension";
import { sanitizeSubjects } from "@/lib/subjectUtils";
import { refreshPlanRoadmapSteps } from "@/lib/preparePlanRoadmap";
import { createRestFirstPlan, mergeRestFirstBonusIntoPlan } from "@/lib/restFirstPath";
import {
  createV4FreeTimeBlock,
  createV4SessionPlan,
  resolveStudyingElapsedSeconds,
} from "@/lib/v4Session";
import { withUserSelectedTodayTotal } from "@/lib/userTodayTotal";
import {
  applyStudySecondsToCosmos,
  rebuildPlanet,
  selectActivePlanet,
} from "@/lib/cosmos/progress";
import {
  snapshotStudyingBaseline,
  type StudyingStageBaseline,
} from "@/lib/cosmos/stageReveal";
import {
  buildStudyCompletionReward,
  type StudyCompletionReward,
} from "@/lib/cosmos/studyCompletionReward";
import { defaultCosmosProgress } from "@/lib/cosmos/types";
import type { CosmosProgress, PlanetId } from "@/lib/cosmos/types";
import {
  cancelAllCrisisForExtend,
  cancelCrisisExtendNotification,
  cancelCrisisNoReturnNotification,
  cancelFreeTimeNotifications,
  cancelStudyEndNotification,
  cancelStudyPickupCrisisNotification,
  cancelStudyPickupNotification,
  invalidateCrisisLocalStateForExtend,
  onFreeTimeAwaitingContinue,
  scheduleCrisisExtendNotification,
  scheduleCrisisNoReturnWipeBurst,
  scheduleFreeTimeNotifications,
} from "@/lib/notifications/notificationService";
import {
  claimFreeTimePushSession,
  shouldCancelLadderOnEarlyProceed,
} from "@/lib/notifications/freeTimePushGuard";
import { isV4FreeTimeRewardBlock } from "@/lib/notifications/isV4FreeTimeReward";
import { emptyAfterTaskRows, normalizeAfterTaskRows, type AfterTaskRow } from "@/lib/breakAfterTasks";
import {
  isStudyPickupAwaitingFlow,
  type StudyPickupReservation,
} from "@/lib/studyPickup";
import { syncStudyPickupTasksSideEffects } from "@/lib/studyPickupTasksSync";

/** 自由時間 Push の戻り先（hook 側と同じ優先順位） */
function resolveFreeTimePushReturnUrl(s: {
  studyPickup: StudyPickupReservation | null;
  studyPickupAwaitingContinue: boolean;
  freeTimeContinueMode: "study-setup" | "resume-study" | null;
  restFirstPath: boolean;
  restFirstSpecialFreeTimeOnly: boolean;
  restFirstExtensionActive: boolean;
  isStudying: boolean;
}): string {
  if (isStudyPickupAwaitingFlow(s)) return "/pickup-complete";
  if (s.freeTimeContinueMode === "resume-study") return "/session?resume=1";
  if (
    s.restFirstPath ||
    s.restFirstSpecialFreeTimeOnly ||
    s.restFirstExtensionActive
  ) {
    return "/break?resume=1";
  }
  if (s.isStudying) return "/session?resume=1";
  return "/break?resume=1";
}

/**
 * React effect の cancelled レースを避け、自由時間開始直後に必ず schedule を起動する。
 * permission / subscription 等のゲートは scheduleFreeTimeNotifications 内に残る。
 *
 * @param options.durationMinutes 延長で選んだ分数を優先（短休憩コンパクト判定用）
 * @param options.forceRewrite 延長時は旧 endsAt ラダーを必ず差し替える
 */
function kickFreeTimePushFromStore(
  get: () => {
    timerEndsAt: number | null;
    freeTimeAwaitingContinue: boolean;
    currentBlock: import("@/lib/types").ScheduleBlock | null;
    plan: import("@/lib/types").DailyPlan | null;
    restFirstSpecialFreeTimeOnly: boolean;
    restFirstExtensionActive: boolean;
    restFirstPath: boolean;
    studyPickup: StudyPickupReservation | null;
    studyPickupAwaitingContinue: boolean;
    freeTimeContinueMode: "study-setup" | "resume-study" | null;
    isStudying: boolean;
  },
  options?: { durationMinutes?: number; forceRewrite?: boolean }
): void {
  const s = get();
  const endsAt = s.timerEndsAt;
  if (endsAt == null || !Number.isFinite(endsAt) || endsAt <= Date.now()) return;
  if (s.freeTimeAwaitingContinue) return;
  if (
    !isV4FreeTimeRewardBlock({
      currentBlock: s.currentBlock,
      plan: s.plan,
      restFirstSpecialFreeTimeOnly: s.restFirstSpecialFreeTimeOnly,
      restFirstExtensionActive: s.restFirstExtensionActive,
      restFirstPath: s.restFirstPath,
    })
  ) {
    return;
  }
  const fromOption =
    options?.durationMinutes != null &&
    Number.isFinite(options.durationMinutes)
      ? Math.max(1, Math.min(600, Math.round(options.durationMinutes))) *
        60_000
      : null;
  const fromBlock =
    s.currentBlock?.durationMinutes != null &&
    Number.isFinite(s.currentBlock.durationMinutes)
      ? s.currentBlock.durationMinutes * 60_000
      : null;
  const durationMs = fromOption ?? fromBlock;
  // ホーム戻り cancel の非同期完了より先に世代を上げ、古い cancel を無効化
  claimFreeTimePushSession();
  console.info("[push] free-time: kick schedule", {
    endsAt,
    durationMs,
    forceRewrite: options?.forceRewrite === true,
    reason: options?.forceRewrite ? "extend-or-force" : "start",
  });
  void scheduleFreeTimeNotifications(endsAt, resolveFreeTimePushReturnUrl(s), {
    durationMs,
    forceRewrite: options?.forceRewrite === true,
  });
}

/**
 * 未確定の「いま動いている区間」だけを宇宙へ確定する。
 * studyingElapsedSeconds に積んだ分は入場時などに既に確定済みなので二重加算しない。
 */
function takePendingStudyCommit(s: {
  cosmos: CosmosProgress;
  studyingStartedAt: number | null;
  studyingElapsedSeconds: number;
}): {
  cosmos: CosmosProgress;
  committedSeconds: number;
  pausedTotal: number;
} {
  const segment = s.studyingStartedAt
    ? Math.max(0, Math.floor((Date.now() - s.studyingStartedAt) / 1000))
    : 0;
  const pausedTotal = s.studyingElapsedSeconds + segment;
  if (segment <= 0) {
    return { cosmos: s.cosmos, committedSeconds: 0, pausedTotal };
  }
  return {
    cosmos: applyStudySecondsToCosmos(s.cosmos, segment),
    committedSeconds: segment,
    pausedTotal,
  };
}
import {
  DailyPlan,
  DailyRecord,
  RoadmapStep,
  ScheduleBlock,
  SessionPhase,
  StudyMode,
  StudyTimingMode,
  StudyTension,
  CourseTrack,
  SubjectConfig,
  UserProfile,
} from "@/lib/types";

interface AppState {
  setupLockedAt: string | null;
  profile: UserProfile;
  /** @deprecated 互換用。表示は userSelectedTodayTotalMinutes を使う */
  todayMinutes: number;
  /** ホーム「今日の時間」。ユーザーが確定した値のみ更新 */
  userSelectedTodayTotalMinutes: number;
  todayRewardMinutes: number;
  todayStudyTension: StudyTension | null;
  todaySubjectIds: string[];
  subjectsDeferred: boolean;
  plan: DailyPlan | null;
  currentBlock: ScheduleBlock | null;
  sessionPhase: SessionPhase | null;
  remainingSeconds: number;
  isRunning: boolean;
  /** 壁時計ベースのタイマー終了時刻（ms） */
  timerEndsAt: number | null;
  /** 完了画面からの＋20分勉強（ロードマップを経由しない） */
  routeExtensionSession: boolean;
  /** ホームで「まず先に休憩」を選んだ */
  restFirstPath: boolean;
  /** 先に休むルートの特別フリータイムのみ実行中（勉強セットアップ前） */
  restFirstSpecialFreeTimeOnly: boolean;
  /** 自由時間終了後、勉強へ進むか延長するか待っている */
  freeTimeAwaitingContinue: boolean;
  /** 直前に終わった自由時間（分）— 完了画面表示用 */
  freeTimeCompletedMinutes: number;
  /** 完了画面の「勉強に進む」の遷移先 */
  freeTimeContinueMode: "study-setup" | "resume-study" | null;
  /** 延長休憩のタイマー実行中 */
  restFirstExtensionActive: boolean;
  /** 完了画面からの延長回数（2回目以降で危機通知） */
  freeTimeExtensionCount: number;
  /** Version4: 勉強中（タイマーなし） */
  isStudying: boolean;
  /** Version4: いまの勉強区間の開始時刻（ms） */
  studyingStartedAt: number | null;
  /** Version4: 自由時間中に止めた累計勉強秒 */
  studyingElapsedSeconds: number;
  /** Version4: 経過時間 / タイマー（セットアップで選択） */
  studyTimingMode: StudyTimingMode | null;
  studyTimerDurationMinutes: number | null;
  /** 休憩中に止めた勉強タイマーの残り秒。再開時はここから続ける */
  studyTimerRemainingSeconds: number | null;
  studyTimerEndsAt: number | null;
  studyTimerEnded: boolean;
  dailyRecords: DailyRecord[];
  /** 「始めた」記録。dailyRecords には足さない */
  studyStarts: StudyStart[];
  /** 終了時のできた／途中／できなかった＋一言 */
  sessionReflections: SessionReflection[];
  /** 終了直後の振り返り待ち（永続化しない） */
  awaitingSessionReflection: boolean;
  /** 宇宙・惑星進捗 */
  cosmos: CosmosProgress;
  /** 今回の勉強開始時ステージ（終了演出の from） */
  studyingStageBaseline: StudyingStageBaseline | null;
  /** /complete で再生する勉強完了リワード（一回限り） */
  pendingStudyCompletionReward: StudyCompletionReward | null;
  /** 先行お迎え（1回限り） */
  studyPickup: StudyPickupReservation | null;
  /** 先行お迎えの勉強内容 */
  studyPickupTasks: AfterTaskRow[];
  /** Slice 3: 直近成功予約の時刻・内容（ホーム戻りクリア後も残す） */
  studyBookingMemory: StudyBookingMemory | null;
  /** 予約時刻到来後、開始待ち */
  studyPickupAwaitingContinue: boolean;

  completeOnboarding: (data: {
    age: number;
    subjects: SubjectConfig[];
    testDate: string;
  }) => void;
  setMode: (mode: StudyMode) => void;
  setTestDate: (testDate: string) => void;
  setTodayMinutes: (minutes: number) => void;
  setTodayRewardMinutes: (minutes: number) => void;
  setTodayStudyTension: (tension: StudyTension | null) => void;
  setTodaySubjectIds: (ids: string[]) => void;
  setSubjectsDeferred: () => void;
  setRestFirstPath: (value: boolean) => void;
  /** ホーム「まず先に休憩」— 古い rest-first 状態を消して /break へ進む */
  beginRestFirstBreakFromHome: () => void;
  initRestFirstSpecialFreeTime: (minutes: number) => void;
  extendRestFirstFreeTime: (
    minutes: number,
    options?: { deferPushKick?: boolean }
  ) => void;
  proceedAfterFreeTimeComplete: () => void;
  extendFreeTimeAfterComplete: (minutes: number) => void;
  /** 延長開始後: 選んだ分数のラダーを force で張り直す */
  ensureFreeTimeLadderForExtend: (minutes: number) => void;
  startStudying: (options?: {
    timingMode?: StudyTimingMode;
    timerMinutes?: number;
    preserveProgress?: boolean;
    /** false のとき時計はまだ動かさない（勉強画面で開始を待つ） */
    autoStart?: boolean;
  }) => void;
  /** 休憩後に前の勉強セッションをそのまま再開 */
  continueStudyingSession: () => void;
  markStudyTimerEnded: () => void;
  extendStudyTimer: (minutes: number) => void;
  enterFreeTime: (
    minutes: number,
    options?: { deferPushKick?: boolean }
  ) => void;
  finishStudyingDay: () => void;
  consumeStudyCompletionReward: () => void;
  /** 勉強中の未確定秒を宇宙へ保存（ホーム退避など） */
  commitPendingStudyProgress: () => void;
  /** タイマー非表示画面に留まるとき、内部カウントを止める */
  pauseClocksOffTimerScreen: () => void;
  initDailyPlan: () => void;
  initOpenEndedPlan: () => DailyPlan | null;
  /** @deprecated 端末内生成を優先。互換のため残す */
  initDailyPlanAsync: () => Promise<DailyPlan | null>;
  initOpenEndedPlanAsync: () => Promise<DailyPlan | null>;
  setPlanRoadmapSteps: (steps: RoadmapStep[]) => void;
  updateRoadmapStepMinutes: (stepId: string, rawMinutes: number) => void;
  updateTensionBonusMinutes: (rawMinutes: number) => void;
  startSession: (options?: { autoRun?: boolean }) => void;
  completeStudyBlock: () => boolean;
  completeRewardBlock: () => boolean;
  tick: () => void;
  setRunning: (running: boolean) => void;
  syncTimerFromWallClock: () => void;
  addDailyRecord: (
    studyMinutes: number,
    unlockedMinutes: number,
    desireLabel: string
  ) => void;
  /** Slice 1: セッション終了の短い振り返りを保存 */
  recordSessionReflection: (input: {
    outcome: SessionOutcome;
    note?: string;
  }) => void;
  skipSessionReflection: () => void;
  resetSession: () => void;
  finishOpenEndedSession: () => void;
  extendRoute: (additionalTotal?: number) => void;
  extendRouteAndContinue: (additionalTotal?: number) => void;
  resetAll: () => void;
  setSubjects: (subjects: SubjectConfig[]) => void;
  /** 初回 Big Bang を見終わった／スキップした */
  markBigBangSeen: () => void;
  /** 太陽完成後、進行する惑星を選ぶ（各天体の進捗は保持） */
  selectCosmosPlanet: (id: PlanetId) => void;
  /** 完成済み惑星をリセットして、もう一度作る */
  rebuildCosmosPlanet: (id: PlanetId) => void;
  setStudyPickupReservation: (reservation: StudyPickupReservation | null) => void;
  setStudyPickupTasks: (rows: AfterTaskRow[]) => void;
  rememberStudyBooking: (input: {
    hour: number;
    minute: number;
    tasks: AfterTaskRow[];
  }) => void;
  setStudyPickupAwaitingContinue: (value: boolean) => void;
  /** 同じ id は1件だけ残す */
  recordStudyStart: (row: StudyStart) => void;
}

function startBlock(block: ScheduleBlock, autoRun: boolean) {
  const remainingSeconds = block.durationMinutes * 60;
  return {
    currentBlock: block,
    remainingSeconds,
    isRunning: autoRun,
    timerEndsAt: autoRun ? buildTimerEndsAt(remainingSeconds) : null,
  };
}

function clearTimerFields() {
  return {
    isRunning: false,
    remainingSeconds: 0,
    timerEndsAt: null as number | null,
  };
}

function clearStudyTimerFields() {
  return {
    studyTimingMode: null as StudyTimingMode | null,
    studyTimerDurationMinutes: null as number | null,
    studyTimerRemainingSeconds: null as number | null,
    studyTimerEndsAt: null as number | null,
    studyTimerEnded: false,
  };
}

function freezeStudyTimerRemaining(s: {
  studyTimingMode: StudyTimingMode | null;
  studyTimerEndsAt: number | null;
  studyTimerRemainingSeconds: number | null;
  studyTimerDurationMinutes: number | null;
}): number | null {
  if (s.studyTimingMode !== "timer") return null;
  if (s.studyTimerEndsAt != null) {
    return Math.max(0, Math.ceil((s.studyTimerEndsAt - Date.now()) / 1000));
  }
  if (s.studyTimerRemainingSeconds != null) {
    return s.studyTimerRemainingSeconds;
  }
  if (s.studyTimerDurationMinutes != null) {
    return s.studyTimerDurationMinutes * 60;
  }
  return null;
}

function extendOpenEndedWithRoadmap(
  plan: DailyPlan,
  profile: UserProfile,
  todaySubjectIds: string[]
): DailyPlan {
  return refreshPlanRoadmapSteps(
    profile,
    extendOpenEndedCycle(plan),
    todaySubjectIds
  );
}

const initialState = {
  setupLockedAt: null as string | null,
  profile: defaultProfile(),
  todayMinutes: 0,
  userSelectedTodayTotalMinutes: 0,
  todayRewardMinutes: 0,
  todayStudyTension: null as StudyTension | null,
  todaySubjectIds: [] as string[],
  subjectsDeferred: false,
  plan: null as DailyPlan | null,
  currentBlock: null as ScheduleBlock | null,
  sessionPhase: null as SessionPhase | null,
  remainingSeconds: 0,
  isRunning: false,
  timerEndsAt: null as number | null,
  routeExtensionSession: false,
  restFirstPath: false,
  restFirstSpecialFreeTimeOnly: false,
  freeTimeAwaitingContinue: false,
  freeTimeCompletedMinutes: 0,
  freeTimeContinueMode: null as "study-setup" | "resume-study" | null,
  restFirstExtensionActive: false,
  freeTimeExtensionCount: 0,
  isStudying: false,
  studyingStartedAt: null as number | null,
  studyingElapsedSeconds: 0,
  studyTimingMode: null,
  studyTimerDurationMinutes: null,
  studyTimerRemainingSeconds: null,
  studyTimerEndsAt: null,
  studyTimerEnded: false,
  dailyRecords: [] as DailyRecord[],
  studyStarts: [] as StudyStart[],
  sessionReflections: [] as SessionReflection[],
  awaitingSessionReflection: false,
  cosmos: defaultCosmosProgress(),
  studyingStageBaseline: null as StudyingStageBaseline | null,
  pendingStudyCompletionReward: null as StudyCompletionReward | null,
  studyPickup: null as StudyPickupReservation | null,
  studyPickupTasks: emptyAfterTaskRows(),
  studyBookingMemory: null as StudyBookingMemory | null,
  studyPickupAwaitingContinue: false,
};

export const useAppStore = create<AppState>()((set, get) => ({
      ...initialState,
      completeOnboarding: (data) => {
        const subjects = sanitizeSubjects(data.subjects);
        set({
          setupLockedAt: new Date().toISOString(),
          profile: {
            age: normalizeAge(data.age),
            grade: "",
            courseTrack: "arts",
            desires: [],
            subjects,
            testDate: data.testDate,
            mode: "self_study",
            onboardingComplete: true,
          },
        });
      },

      setMode: (mode) =>
        set((s) => ({
          profile: withStableProfile(s.profile, { mode }),
        })),

      setTestDate: (testDate) =>
        set((s) => ({
          profile: withStableProfile(s.profile, { testDate }),
        })),

      setTodayMinutes: (minutes) =>
        set(withUserSelectedTodayTotal(minutes, get())),

      setTodayRewardMinutes: (minutes) =>
        set({ todayRewardMinutes: minutes }),

      setTodayStudyTension: (tension) =>
        set((s) => {
          const keepDeferred =
            isAverseTension(tension) && s.subjectsDeferred;
          return {
            todayStudyTension: tension,
            subjectsDeferred: keepDeferred ? s.subjectsDeferred : false,
            plan: s.plan
              ? applyStudyTensionToPlan(
                  {
                    ...s.plan,
                    subjectsDeferred: keepDeferred ? s.subjectsDeferred : false,
                  },
                  tension,
                  { resetRoadmap: s.plan.log.length === 0 }
                )
              : null,
          };
        }),

      setTodaySubjectIds: (ids) =>
        set((s) => {
          const subjectsDeferred = false;
          if (!s.plan) {
            return { todaySubjectIds: ids, subjectsDeferred };
          }

          const synced = syncPlanAndBlockForTodaySubjects({
            plan: { ...s.plan, subjectsDeferred },
            profile: s.profile,
            todaySubjectIds: ids,
            subjectsDeferred,
            currentBlock: s.currentBlock,
            remainingSeconds: s.remainingSeconds,
            isRunning: s.isRunning,
          });

          return {
            todaySubjectIds: ids,
            subjectsDeferred,
            plan: synced.plan,
            currentBlock: synced.currentBlock,
            remainingSeconds: synced.remainingSeconds,
          };
        }),

      setSubjectsDeferred: () =>
        set((s) => {
          const subjectsDeferred = true;
          const ids: string[] = [];
          if (!s.plan) {
            return { todaySubjectIds: ids, subjectsDeferred };
          }

          const synced = syncPlanAndBlockForTodaySubjects({
            plan: { ...s.plan, subjectsDeferred },
            profile: s.profile,
            todaySubjectIds: ids,
            subjectsDeferred,
            currentBlock: s.currentBlock,
            remainingSeconds: s.remainingSeconds,
            isRunning: s.isRunning,
          });

          return {
            todaySubjectIds: ids,
            subjectsDeferred,
            plan: synced.plan,
            currentBlock: synced.currentBlock,
            remainingSeconds: synced.remainingSeconds,
          };
        }),

      setRestFirstPath: (value) =>
        set({
          restFirstPath: value,
          ...(value
            ? {}
            : {
                restFirstSpecialFreeTimeOnly: false,
                freeTimeAwaitingContinue: false,
                freeTimeCompletedMinutes: 0,
                freeTimeContinueMode: null,
                restFirstExtensionActive: false,
              }),
        }),

      beginRestFirstBreakFromHome: () => {
        void cancelCrisisNoReturnNotification();
        void cancelCrisisExtendNotification();
        set({
          restFirstPath: true,
          restFirstSpecialFreeTimeOnly: false,
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          restFirstExtensionActive: false,
          freeTimeExtensionCount: 0,
          plan: null,
          currentBlock: null,
          sessionPhase: null,
          routeExtensionSession: false,
          isStudying: false,
          studyingStartedAt: null,
          studyingElapsedSeconds: 0,
          ...clearTimerFields(),
        });
      },

      initRestFirstSpecialFreeTime: (minutes) => {
        const s = get();
        const safeMinutes = Math.max(1, Math.min(600, Math.round(minutes)));
        void cancelCrisisNoReturnNotification();
        void cancelCrisisExtendNotification();
        set({
          restFirstPath: true,
          restFirstSpecialFreeTimeOnly: true,
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          restFirstExtensionActive: false,
          freeTimeExtensionCount: 0,
          isStudying: false,
          studyingStartedAt: null,
          studyingElapsedSeconds: 0,
          plan: createRestFirstPlan(s.profile, safeMinutes),
          currentBlock: null,
          sessionPhase: null,
          routeExtensionSession: false,
          ...clearTimerFields(),
        });
      },

      extendRestFirstFreeTime: (minutes, options) => {
        const s = get();
        const safeMinutes = Math.max(1, Math.min(600, Math.round(minutes)));
        const block = createV4FreeTimeBlock(safeMinutes);
        // plan / restFirstPath 欠損でも延長タイマーを必ず開始（通知戻りでセットアップに落ちない）
        const plan = s.plan ?? createRestFirstPlan(s.profile, safeMinutes);
        clearIntentionalHomeNavigation();
        set({
          restFirstPath: true,
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          restFirstExtensionActive: true,
          restFirstSpecialFreeTimeOnly: false,
          plan,
          ...startBlock(block, true),
          sessionPhase: "reward",
        });
        if (!options?.deferPushKick) kickFreeTimePushFromStore(get);
      },

      proceedAfterFreeTimeComplete: () => {
        const s = get();
        if (!s.freeTimeAwaitingContinue) return;
        const mode = s.freeTimeContinueMode;
        const freeTimeEndsAtHint = s.timerEndsAt;
        const base = {
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          restFirstExtensionActive: false,
        };
        if (mode === "resume-study") {
          set({
            ...base,
            isStudying: true,
            studyingStartedAt: null,
            restFirstPath: false,
            restFirstSpecialFreeTimeOnly: false,
          });
        } else {
          set({
            ...base,
            restFirstPath: false,
            restFirstSpecialFreeTimeOnly: false,
          });
        }
        // FT cancel が危機も wipe。お迎え危機は並行で先に切る（M16: purge）
        void cancelStudyPickupCrisisNotification({ purge: true });
        void cancelFreeTimeNotifications({
          includeServer: true,
          force: true,
          reason: "start-study-clear-ft",
          endsAt: freeTimeEndsAtHint,
        });
        void cancelAllCrisisForExtend("start-study-clear-ft");
      },

      extendFreeTimeAfterComplete: (minutes) => {
        const s = get();
        const mode = s.freeTimeContinueMode;
        const nextCount = (s.freeTimeExtensionCount ?? 0) + 1;
        const safeMinutes = Math.max(1, Math.min(600, Math.round(minutes)));
        const pickupFlow = isStudyPickupAwaitingFlow(s);
        const returnUrl = pickupFlow
          ? "/pickup-complete"
          : mode === "resume-study"
            ? "/session"
            : "/break";
        set({
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          freeTimeExtensionCount: nextCount,
        });
        // UI のタイマーは即開始。ラダーも即 kick（危機 wipe 待ちで空白を作らない）
        if (mode === "resume-study") {
          get().enterFreeTime(safeMinutes, { deferPushKick: true });
        } else {
          get().extendRestFirstFreeTime(safeMinutes, { deferPushKick: true });
        }
        // 進行中の awaiting-continue cancel より先に世代を上げ、新ラダーを消させない
        claimFreeTimePushSession();
        // サーバ cancel 前にローカル危機を同期破棄（即 kick 並列でも幽霊再予約しない）
        invalidateCrisisLocalStateForExtend("extend-free-time-after-complete");
        // M3: cancelAll 開始前の隙間も wipe burst（cancelAll 内でも再スケジュール）
        scheduleCrisisNoReturnWipeBurst("extend-free-time-after-complete");
        get().ensureFreeTimeLadderForExtend(safeMinutes);
        void (async () => {
          await cancelAllCrisisForExtend("extend-free-time-after-complete");
          if (nextCount >= 2 && safeMinutes >= 2) {
            // M4: cancel 完了後に await で延長危機を立て、sweep とのレースを縮める
            await scheduleCrisisExtendNotification(
              Date.now() + 60_000,
              returnUrl
            );
          }
          // 危機 wipe 後にもう一度 force（eager cancel レースの復元）
          get().ensureFreeTimeLadderForExtend(safeMinutes);
        })();
      },

      ensureFreeTimeLadderForExtend: (minutes) => {
        const safeMinutes = Math.max(1, Math.min(600, Math.round(minutes)));
        kickFreeTimePushFromStore(get, {
          durationMinutes: safeMinutes,
          forceRewrite: true,
        });
      },

      startStudying: (options) => {
        const s = get();
        const timingMode = options?.timingMode ?? "elapsed";
        const preserveProgress = options?.preserveProgress ?? false;
        const autoStart = options?.autoStart !== false;
        const timerMinutes =
          timingMode === "timer" ? options?.timerMinutes : undefined;
        const safeTimerMinutes =
          timerMinutes != null
            ? Math.max(1, Math.min(600, Math.round(timerMinutes)))
            : null;
        const now = Date.now();
        const startedAt = autoStart ? now : null;

        const reuseRemaining =
          preserveProgress &&
          timingMode === "timer" &&
          s.studyTimingMode === "timer" &&
          (safeTimerMinutes == null ||
            safeTimerMinutes === s.studyTimerDurationMinutes) &&
          (s.studyTimerRemainingSeconds ?? 0) > 0;
        const remainingSeconds = reuseRemaining
          ? s.studyTimerRemainingSeconds
          : timingMode === "timer" && safeTimerMinutes
            ? safeTimerMinutes * 60
            : null;

        if (preserveProgress && s.isStudying) {
          set({
            isStudying: true,
            studyingStartedAt: startedAt,
            studyingElapsedSeconds: s.studyingElapsedSeconds,
            cosmos: s.cosmos,
            // 途中再開では開始時ベースラインを維持
            studyingStageBaseline:
              s.studyingStageBaseline ?? snapshotStudyingBaseline(s.cosmos),
            studyTimingMode: timingMode,
            studyTimerDurationMinutes:
              timingMode === "timer"
                ? (safeTimerMinutes ?? s.studyTimerDurationMinutes)
                : null,
            studyTimerRemainingSeconds: remainingSeconds,
            studyTimerEndsAt:
              timingMode === "timer" && remainingSeconds && autoStart
                ? now + remainingSeconds * 1000
                : null,
            studyTimerEnded: false,
            restFirstSpecialFreeTimeOnly: false,
            restFirstPath: false,
            freeTimeAwaitingContinue: false,
            freeTimeContinueMode: null,
            restFirstExtensionActive: false,
          });
          // 先に予約を捨ててから Push 破棄（reconcile が復活させない）
          const freeTimeEndsAtHint = s.timerEndsAt;
          set({ studyPickup: null, studyPickupAwaitingContinue: false });
          void (async () => {
            await cancelStudyPickupNotification({
              force: true,
              reason: "start-studying-from-pickup",
            });
            await Promise.all([
              cancelFreeTimeNotifications({
                includeServer: true,
                force: true,
                reason: "start-studying-from-pickup",
                endsAt: freeTimeEndsAtHint,
              }),
              cancelAllCrisisForExtend("start-studying-from-pickup"),
            ]);
          })();
          return;
        }

        const { cosmos } = takePendingStudyCommit(s);
        // clearTimer 前に保持（cancel の near-end keep 判定用）
        const freeTimeEndsAtHint = s.timerEndsAt;
        set({
          cosmos,
          isStudying: true,
          studyingStartedAt: startedAt,
          studyingElapsedSeconds: 0,
          studyingStageBaseline: snapshotStudyingBaseline(cosmos),
          studyTimingMode: timingMode,
          studyTimerDurationMinutes:
            timingMode === "timer" ? safeTimerMinutes : null,
          studyTimerRemainingSeconds: remainingSeconds,
          studyTimerEndsAt:
            timingMode === "timer" && remainingSeconds && autoStart
              ? now + remainingSeconds * 1000
              : null,
          studyTimerEnded: false,
          restFirstSpecialFreeTimeOnly: false,
          restFirstPath: false,
          routeExtensionSession: false,
          freeTimeAwaitingContinue: false,
          freeTimeContinueMode: null,
          restFirstExtensionActive: false,
          plan: mergeRestFirstBonusIntoPlan(
            createV4SessionPlan(s.profile),
            s.plan
          ),
          currentBlock: null,
          sessionPhase: null,
          ...clearTimerFields(),
        });
        // 先に予約を捨ててから Push を即座破棄（溜め込み禁止）
        set({ studyPickup: null, studyPickupAwaitingContinue: false });
        void (async () => {
          await cancelStudyPickupNotification({
            force: true,
            reason: "start-studying",
          });
          await Promise.all([
            cancelFreeTimeNotifications({
              includeServer: true,
              force: true,
              reason: "start-studying",
              endsAt: freeTimeEndsAtHint,
            }),
            cancelAllCrisisForExtend("start-studying"),
          ]);
        })();
      },

      continueStudyingSession: () => {
        const s = get();
        if (!s.isStudying) return;
        const now = Date.now();
        const remainingSeconds = freezeStudyTimerRemaining(s);
        if (
          s.studyTimingMode === "timer" &&
          (remainingSeconds == null || remainingSeconds <= 0)
        ) {
          set({
            studyingStartedAt: null,
            studyTimerEnded: true,
            studyTimerEndsAt: null,
            studyTimerRemainingSeconds: 0,
            restFirstPath: false,
            restFirstSpecialFreeTimeOnly: false,
          });
          void cancelFreeTimeNotifications({
            includeServer: true,
            force: true,
            reason: "continue-study-timer-done",
          });
          return;
        }
        const next: {
          studyingStartedAt: number;
          studyTimerEnded: boolean;
          restFirstPath: boolean;
          restFirstSpecialFreeTimeOnly: boolean;
          studyTimerEndsAt?: number | null;
          studyTimerRemainingSeconds?: number | null;
        } = {
          studyingStartedAt: now,
          studyTimerEnded: false,
          restFirstPath: false,
          restFirstSpecialFreeTimeOnly: false,
        };
        if (s.studyTimingMode === "timer" && remainingSeconds != null) {
          next.studyTimerEndsAt = now + remainingSeconds * 1000;
          next.studyTimerRemainingSeconds = remainingSeconds;
        }
        set(next);
        void cancelFreeTimeNotifications({
          includeServer: true,
          force: true,
          reason: "continue-studying",
        });
      },

      markStudyTimerEnded: () => {
        const s = get();
        if (s.studyTimerEnded || s.studyTimingMode !== "timer") {
          return;
        }
        // 終了時刻を残し、勉強クロックは動かし続ける（超過分の計測・宇宙進捗用）
        const endedAt = s.studyTimerEndsAt ?? Date.now();
        set({
          studyTimerEnded: true,
          studyTimerEndsAt: endedAt,
          studyTimerRemainingSeconds: 0,
        });
        // Push の cancel は StudyingView / useStudyEndPushSync 側。
        // 非表示中にここで消すと終了通知が届かない。
      },

      extendStudyTimer: (minutes) => {
        const s = get();
        if (s.studyTimingMode !== "timer") return;
        const safeMinutes = Math.max(1, Math.min(600, Math.round(minutes)));
        const now = Date.now();
        // 超過分も含めていったん確定してから延長タイマーを張り直す
        const { cosmos, pausedTotal } = takePendingStudyCommit(s);
        set({
          cosmos,
          studyingElapsedSeconds: pausedTotal,
          studyTimerEnded: false,
          studyTimerDurationMinutes: safeMinutes,
          studyTimerRemainingSeconds: safeMinutes * 60,
          studyTimerEndsAt: now + safeMinutes * 60_000,
          studyingStartedAt: now,
        });
      },

      enterFreeTime: (minutes, options) => {
        const s = get();
        const plan = s.plan ?? createV4SessionPlan(s.profile);
        const block = createV4FreeTimeBlock(minutes);
        // 動いている区間だけ宇宙へ。累計勉強秒は一時停止して保持（再開でゼロにしない）
        const { cosmos, pausedTotal } = takePendingStudyCommit(s);
        const studyMinutes = Math.max(
          plan.studyDoneMinutes ?? 0,
          Math.floor(pausedTotal / 60)
        );
        const remainingSeconds = freezeStudyTimerRemaining(s);
        // 残存ホーム窓で freeTimePushAlive が false のまま schedule されないのを防ぐ
        clearIntentionalHomeNavigation();
        set({
          cosmos,
          isStudying: true,
          studyingStartedAt: null,
          studyingElapsedSeconds: pausedTotal,
          studyTimerRemainingSeconds: remainingSeconds,
          studyTimerEndsAt: null,
          studyTimerEnded: false,
          // extendRestFirstFreeTime と同様。残りフラグで schedule が永久スキップされるのを防ぐ
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          plan: {
            ...plan,
            v4Studying: true,
            v4Finished: false,
            studyDoneMinutes: studyMinutes,
          },
          ...startBlock(block, true),
          sessionPhase: "reward",
        });
        void cancelStudyEndNotification({ includeServer: true });
        if (!options?.deferPushKick) kickFreeTimePushFromStore(get);
      },

      finishStudyingDay: () => {
        const s = get();
        const cosmosBeforeCommit = s.cosmos;
        const { cosmos, pausedTotal } = takePendingStudyCommit(s);
        // このプラン内の勉強合計（自由時間挟みも含む）
        const thisPlanStudyMinutes = Math.max(
          s.plan?.studyDoneMinutes ?? 0,
          Math.floor(pausedTotal / 60)
        );
        const rewardMinutes = s.plan?.rewardDoneMinutes ?? 0;
        // 今日の累計 = 既に記録済みの分 + 今回プラン分
        const today = todayStrJST();
        const priorTodayStudy =
          s.dailyRecords.find((r) => r.date === today)?.studyMinutes ?? 0;
        const todayStudyTotal = priorTodayStudy + thisPlanStudyMinutes;
        const pendingStudyCompletionReward = buildStudyCompletionReward({
          baseline: s.studyingStageBaseline,
          cosmosBeforeCommit,
          cosmosAfter: cosmos,
          studySeconds: pausedTotal,
        });
        set({
          isStudying: false,
          studyingStartedAt: null,
          studyingElapsedSeconds: 0,
          studyingStageBaseline: null,
          pendingStudyCompletionReward,
          ...clearStudyTimerFields(),
          cosmos,
          plan: s.plan
            ? {
                ...s.plan,
                v4Studying: true,
                v4Finished: true,
                studyDoneMinutes: thisPlanStudyMinutes,
              }
            : null,
          currentBlock: null,
          sessionPhase: null,
          routeExtensionSession: false,
          restFirstSpecialFreeTimeOnly: false,
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          freeTimeExtensionCount: 0,
          awaitingSessionReflection: true,
          ...clearTimerFields(),
        });
        void cancelCrisisNoReturnNotification();
        void cancelCrisisExtendNotification();
        if (
          todayStudyTotal > 0 ||
          rewardMinutes > 0 ||
          s.plan?.log?.length
        ) {
          const priorReward =
            s.dailyRecords.find((r) => r.date === today)?.unlockedMinutes ?? 0;
          get().addDailyRecord(
            todayStudyTotal,
            priorReward + rewardMinutes,
            "フリータイム"
          );
        }
      },

      consumeStudyCompletionReward: () => {
        const cur = get().pendingStudyCompletionReward;
        if (!cur) return;
        set({
          pendingStudyCompletionReward: { ...cur, consumed: true },
        });
        // 消費後は次回 hydrate で残らないようクリア
        queueMicrotask(() => {
          if (get().pendingStudyCompletionReward?.rewardId === cur.rewardId) {
            set({ pendingStudyCompletionReward: null });
          }
        });
      },

      commitPendingStudyProgress: () => {
        const s = get();
        if (!s.isStudying && !s.studyingStartedAt && s.studyingElapsedSeconds <= 0) {
          return;
        }
        const { cosmos, committedSeconds, pausedTotal } = takePendingStudyCommit(s);
        if (committedSeconds <= 0 && cosmos === s.cosmos && pausedTotal === s.studyingElapsedSeconds) {
          return;
        }
        const studyMinutes = Math.max(
          s.plan?.studyDoneMinutes ?? 0,
          Math.floor(pausedTotal / 60)
        );
        set({
          cosmos,
          // ホーム退避でも累計は残す（戻ってきたときに続きから）
          studyingStartedAt: null,
          studyingElapsedSeconds: pausedTotal,
          plan: s.plan
            ? {
                ...s.plan,
                studyDoneMinutes: studyMinutes,
              }
            : s.plan,
        });
      },

      pauseClocksOffTimerScreen: () => {
        const s = get();

        // 自由時間の壁時計は止めない（画面外でも Push と一致）
        if (s.currentBlock?.type === "reward") return;

        // 勉強: 累計コミットのみ。isRunning / endsAt は触らない
        const remainingSeconds = freezeStudyTimerRemaining(s);
        const { cosmos, pausedTotal } = takePendingStudyCommit(s);
        const studyMinutes = Math.max(
          s.plan?.studyDoneMinutes ?? 0,
          Math.floor(pausedTotal / 60)
        );

        set({
          cosmos,
          studyingStartedAt: null,
          studyingElapsedSeconds: pausedTotal,
          studyTimerRemainingSeconds: remainingSeconds,
          plan: s.plan
            ? {
                ...s.plan,
                studyDoneMinutes: studyMinutes,
              }
            : s.plan,
        });
      },

      initDailyPlan: () => {
        const s = get();
        const userTotal =
          s.userSelectedTodayTotalMinutes > 0
            ? s.userSelectedTodayTotalMinutes
            : s.todayMinutes;
        const plan = alignPlanTargetsWithFilter(
          applyStudyTensionToPlan(
            {
              ...createDailyPlanFromTotal(s.profile, userTotal),
              todaySubjectIds: s.todaySubjectIds,
              subjectsDeferred: s.subjectsDeferred,
              userSelectedTotalMinutes: userTotal,
            },
            s.todayStudyTension,
            { resetRoadmap: true }
          )
        );
        set({ plan, currentBlock: null, sessionPhase: null, routeExtensionSession: false, ...clearTimerFields() });
      },

      initOpenEndedPlan: () => {
        const s = get();
        const userTotal =
          s.userSelectedTodayTotalMinutes > 0
            ? s.userSelectedTodayTotalMinutes
            : s.todayMinutes;
        let plan = applyStudyTensionToPlan(
          {
            ...createOpenEndedDailyPlan(s.profile, s.todayStudyTension),
            todaySubjectIds: s.todaySubjectIds,
            subjectsDeferred: s.subjectsDeferred,
            studyTension: s.todayStudyTension,
            userSelectedTotalMinutes: userTotal,
          },
          s.todayStudyTension,
          { resetRoadmap: true }
        );
        plan = applyOpenEndedRampRhythm(plan);
        set({
          plan,
          currentBlock: null,
          sessionPhase: null,
          routeExtensionSession: false,
          ...clearTimerFields(),
        });
        return plan;
      },

      initDailyPlanAsync: async () => {
        get().initDailyPlan();
        return get().plan;
      },

      initOpenEndedPlanAsync: async () => {
        return get().initOpenEndedPlan();
      },

      setPlanRoadmapSteps: (steps) =>
        set((s) => {
          if (!s.plan) return { plan: null };
          const plan = alignPlanFromRoadmapSteps(s.plan, steps);
          // プラン目標・ロードマップは同期してよいが、ユーザーが選んだ時間表示は変えない
          return {
            plan: {
              ...plan,
              userSelectedTotalMinutes:
                plan.userSelectedTotalMinutes ??
                s.userSelectedTodayTotalMinutes ??
                s.todayMinutes,
            },
          };
        }),

      updateRoadmapStepMinutes: (stepId, rawMinutes) =>
        set((s) => {
          if (!s.plan?.roadmapSteps?.length) return {};

          const steps = patchRoadmapStepMinutes(
            s.plan.roadmapSteps,
            stepId,
            rawMinutes,
            s.plan.mode
          );
          const plan = alignPlanFromRoadmapSteps(s.plan, steps);

          const edited = steps.find((step) => step.id === stepId);
          if (!edited || s.currentBlock?.id !== stepId || edited.minutes == null) {
            return {
              plan: {
                ...plan,
                userSelectedTotalMinutes:
                  plan.userSelectedTotalMinutes ??
                  s.userSelectedTodayTotalMinutes ??
                  s.todayMinutes,
              },
            };
          }

          const newDuration = edited.minutes;
          const elapsedSeconds = Math.max(
            0,
            s.currentBlock.durationMinutes * 60 - s.remainingSeconds
          );
          const remainingSeconds = Math.max(0, newDuration * 60 - elapsedSeconds);
          const currentBlock: ScheduleBlock = {
            ...s.currentBlock,
            durationMinutes: newDuration,
            endMinute: s.currentBlock.startMinute + newDuration,
            label: edited.label,
          };

          return {
            plan: {
              ...plan,
              userSelectedTotalMinutes:
                plan.userSelectedTotalMinutes ??
                s.userSelectedTodayTotalMinutes ??
                s.todayMinutes,
            },
            currentBlock,
            remainingSeconds,
            timerEndsAt: s.isRunning
              ? buildTimerEndsAt(remainingSeconds)
              : s.timerEndsAt,
          };
        }),

      updateTensionBonusMinutes: (rawMinutes) =>
        set((s) => {
          if (!s.plan) return {};

          const plan = applyTensionBonusMinutesToPlan(s.plan, rawMinutes);
          const minutes = plan.tensionBonusMinutes ?? 0;
          if (minutes <= 0) return { plan };

          if (
            !s.currentBlock ||
            !isTensionBonusBlockId(s.currentBlock.id)
          ) {
            return { plan };
          }

          const currentBlock = applyTensionBonusMinutesToBlock(
            s.currentBlock,
            minutes
          );
          const elapsedSeconds = Math.max(
            0,
            s.currentBlock.durationMinutes * 60 - s.remainingSeconds
          );
          const remainingSeconds = s.isRunning
            ? Math.max(0, minutes * 60 - elapsedSeconds)
            : minutes * 60;

          return {
            plan,
            currentBlock,
            remainingSeconds,
            timerEndsAt: s.isRunning
              ? buildTimerEndsAt(remainingSeconds)
              : s.timerEndsAt,
          };
        }),

      startSession: (options) => {
        const s = get();
        if (!s.plan) return;

        const next = resolveSessionStartBlock(
          s.plan,
          s.profile,
          s.todaySubjectIds
        );
        if (!next) return;

        const autoRun = options?.autoRun ?? false;
        // 先に休む等で報酬タイマーを即開始するときはホーム窓を消して Push 予約を通す
        if (autoRun && next.phase === "reward") {
          clearIntentionalHomeNavigation();
        }

        set({
          ...startBlock(next.block, autoRun),
          sessionPhase: next.phase,
        });
        if (autoRun && next.phase === "reward") {
          kickFreeTimePushFromStore(get);
        }
      },

      completeStudyBlock: () => {
        const s = get();
        const { plan, currentBlock } = s;
        if (!plan || !currentBlock || currentBlock.type !== "study") {
          return false;
        }

        const updatedPlan: DailyPlan = {
          ...plan,
          studyDoneMinutes:
            plan.studyDoneMinutes + currentBlock.durationMinutes,
          log: [...plan.log, logEntryFromBlock(currentBlock)],
        };

        if (s.routeExtensionSession) {
          set({
            plan: updatedPlan,
            currentBlock: null,
            sessionPhase: null,
            ...clearTimerFields(),
          });
          return true;
        }

        if (isPlanComplete(updatedPlan)) {
          set({
            plan: updatedPlan,
            currentBlock: null,
            sessionPhase: null,
            ...clearTimerFields(),
          });
          return true;
        }

        const rewardBlock = createNextRewardBlock(updatedPlan);

        if (!rewardBlock) {
          let workingPlan = updatedPlan;
          if (shouldExtendOpenEndedCycle(workingPlan)) {
            workingPlan = extendOpenEndedWithRoadmap(
              workingPlan,
              s.profile,
              s.todaySubjectIds
            );
          } else if (getRemainingRewardMinutes(workingPlan) > 0) {
            workingPlan = refreshPlanRoadmapSteps(
              s.profile,
              { ...workingPlan, roadmapSteps: undefined },
              s.todaySubjectIds
            );
            const retryReward = createNextRewardBlock(workingPlan);
            if (retryReward) {
              set({
                plan: workingPlan,
                ...startBlock(retryReward, false),
                sessionPhase: "reward",
              });
              return false;
            }
          }

          const studyBlock = createNextStudyBlock(
            workingPlan,
            s.profile,
            s.todaySubjectIds
          );
          if (!studyBlock) {
            set({
              plan: workingPlan,
              currentBlock: null,
              sessionPhase: null,
              ...clearTimerFields(),
            });
            return true;
          }

          set({
            plan: workingPlan,
            ...startBlock(studyBlock, false),
            sessionPhase: "study",
          });
          return false;
        }

        set({
          plan: updatedPlan,
          ...startBlock(rewardBlock, false),
          sessionPhase: "reward",
        });
        return false;
      },

      completeRewardBlock: () => {
        const s = get();
        const { plan, currentBlock } = s;
        if (!plan || !currentBlock || currentBlock.type !== "reward") {
          return true;
        }

        const isMergedReward = currentBlock.id === MERGED_REWARD_STEP_ID;
        const isTensionBonus = isTensionBonusBlockId(currentBlock.id);
        const log = [...plan.log, logEntryFromBlock(currentBlock)];

        // 先に休む／延長のフリータイム完了 → 必ず完了UIへ（フラグ欠損でもセットアップに落とさない）
        const restFirstFreeTimeComplete =
          !s.isStudying &&
          !plan.v4Studying &&
          (s.restFirstExtensionActive ||
            (s.restFirstSpecialFreeTimeOnly && isTensionBonus) ||
            (s.restFirstPath &&
              (currentBlock.id.startsWith("v4-free-") || isTensionBonus)));

        if (restFirstFreeTimeComplete) {
          const updatedPlan: DailyPlan = {
            ...plan,
            ...(isTensionBonus
              ? {
                  tensionBonusDoneMinutes:
                    (plan.tensionBonusDoneMinutes ?? 0) +
                    currentBlock.durationMinutes,
                }
              : {
                  rewardDoneMinutes:
                    plan.rewardDoneMinutes + currentBlock.durationMinutes,
                }),
            log,
          };

          // 予約後の延長終了 → 休憩完了UIではなく予約フロー（/pickup-complete）へ
          // 危機は延長終了 E 基準（自由時間側）を残し、古い T 基準のお迎え危機は使わない
          if (isStudyPickupAwaitingFlow(s) && s.studyPickup) {
            const endsAtForCrisis = s.timerEndsAt;
            const earlyProceed = shouldCancelLadderOnEarlyProceed(
              endsAtForCrisis
            );
            // H3: 早期完了は旧 timerEndsAt ではなく実完了「今」を危機基準にする
            const crisisEndsAt = earlyProceed
              ? Date.now()
              : (endsAtForCrisis ?? Date.now());
            set({
              plan: updatedPlan,
              restFirstPath: false,
              restFirstExtensionActive: false,
              restFirstSpecialFreeTimeOnly: false,
              freeTimeAwaitingContinue: false,
              freeTimeCompletedMinutes: 0,
              freeTimeContinueMode: null,
              studyPickupAwaitingContinue: true,
              currentBlock: null,
              sessionPhase: null,
              ...clearTimerFields(),
            });
            // M16: お迎え危機は purge（cancelled 残留で二重危機にしない）
            void cancelStudyPickupCrisisNotification({ purge: true });
            void cancelCrisisExtendNotification();
            // 早期「先に進む」は未来ラダーを即破棄。定時終了は hooks の grace に任せる
            if (earlyProceed) {
              void cancelFreeTimeNotifications({
                includeServer: true,
                force: true,
                reason: "early-proceed-clear-ladder",
                endsAt: endsAtForCrisis,
              });
            }
            // M17: 成否は hooks の handled-key 規則に任せる（失敗 sticky にしない）
            void onFreeTimeAwaitingContinue("/pickup-complete", {
              endsAt: crisisEndsAt,
            });
            return true;
          }

          {
            const endsAtForCrisis = s.timerEndsAt;
            const earlyProceed = shouldCancelLadderOnEarlyProceed(
              endsAtForCrisis
            );
            const crisisEndsAt = earlyProceed
              ? Date.now()
              : (endsAtForCrisis ?? Date.now());
            set({
              plan: updatedPlan,
              restFirstPath: true,
              restFirstExtensionActive: false,
              restFirstSpecialFreeTimeOnly: false,
              freeTimeAwaitingContinue: true,
              freeTimeCompletedMinutes: currentBlock.durationMinutes,
              freeTimeContinueMode: "study-setup",
              currentBlock: null,
              sessionPhase: null,
              ...clearTimerFields(),
            });
            if (earlyProceed) {
              void cancelFreeTimeNotifications({
                includeServer: true,
                force: true,
                reason: "early-proceed-clear-ladder",
                endsAt: endsAtForCrisis,
              });
            }
            void onFreeTimeAwaitingContinue("/break?resume=1", {
              endsAt: crisisEndsAt,
            });
            return true;
          }
        }

        const updatedPlan: DailyPlan = isMergedReward
          ? {
              ...plan,
              tensionBonusDoneMinutes:
                (plan.tensionBonusDoneMinutes ?? 0) +
                (currentBlock.tensionPortionMinutes ?? 0),
              rewardDoneMinutes:
                plan.rewardDoneMinutes +
                (currentBlock.rewardPortionMinutes ?? 0),
              sessionCount:
                plan.sessionCount +
                ((currentBlock.rewardPortionMinutes ?? 0) > 0 ? 1 : 0),
              log,
            }
          : isTensionBonus
            ? {
                ...plan,
                tensionBonusDoneMinutes:
                  (plan.tensionBonusDoneMinutes ?? 0) +
                  currentBlock.durationMinutes,
                log,
              }
            : {
                ...plan,
                rewardDoneMinutes:
                  plan.rewardDoneMinutes + currentBlock.durationMinutes,
                sessionCount: plan.sessionCount + 1,
                log,
              };

        if (s.isStudying || plan.v4Studying) {
          const { cosmos, pausedTotal } = takePendingStudyCommit(s);
          const studyMinutes = Math.max(
            updatedPlan.studyDoneMinutes ?? 0,
            Math.floor(pausedTotal / 60)
          );
          const endsAtForCrisis = s.timerEndsAt;
          const earlyProceed = shouldCancelLadderOnEarlyProceed(
            endsAtForCrisis
          );
          const crisisEndsAt = earlyProceed
            ? Date.now()
            : (endsAtForCrisis ?? Date.now());
          set({
            cosmos,
            plan: {
              ...updatedPlan,
              studyDoneMinutes: studyMinutes,
            },
            isStudying: true,
            studyingStartedAt: null,
            // 自由時間前までの勉強秒を保持（再開でゼロにしない）
            studyingElapsedSeconds: pausedTotal,
            studyTimerRemainingSeconds: freezeStudyTimerRemaining(s),
            studyTimerEndsAt: null,
            freeTimeAwaitingContinue: true,
            freeTimeCompletedMinutes: currentBlock.durationMinutes,
            freeTimeContinueMode: "resume-study",
            currentBlock: null,
            sessionPhase: null,
            ...clearTimerFields(),
          });
          if (earlyProceed) {
            void cancelFreeTimeNotifications({
              includeServer: true,
              force: true,
              reason: "early-proceed-clear-ladder",
              endsAt: endsAtForCrisis,
            });
          }
          void onFreeTimeAwaitingContinue("/session?resume=1", {
            endsAt: crisisEndsAt,
          });
          return false;
        }

        if (isPlanComplete(updatedPlan)) {
          set({
            plan: updatedPlan,
            currentBlock: null,
            sessionPhase: null,
            ...clearTimerFields(),
          });
          return true;
        }

        let workingPlan = updatedPlan;
        if (shouldExtendOpenEndedCycle(workingPlan)) {
          workingPlan = extendOpenEndedWithRoadmap(
            workingPlan,
            s.profile,
            s.todaySubjectIds
          );
        }

        const nextTension = createTensionBonusRewardBlock(workingPlan);
        if (nextTension) {
          set({
            plan: workingPlan,
            ...startBlock(nextTension, false),
            sessionPhase: "reward",
          });
          return false;
        }

        const nextPreStudy = createPreStudyRewardBlock(workingPlan);
        if (nextPreStudy) {
          set({
            plan: workingPlan,
            ...startBlock(nextPreStudy, false),
            sessionPhase: "reward",
          });
          return false;
        }

        const studyBlock = createNextStudyBlock(
          workingPlan,
          s.profile,
          s.todaySubjectIds
        );
        if (!studyBlock) {
          set({
            plan: workingPlan,
            currentBlock: null,
            sessionPhase: null,
            ...clearTimerFields(),
          });
          return true;
        }

        set({
          plan: workingPlan,
          ...startBlock(studyBlock, false),
          sessionPhase: "study",
        });
        return false;
      },

      tick: () => {
        const s = get();
        if (!s.isRunning) return;
        const timer = reconcileSessionTimer({
          remainingSeconds: s.remainingSeconds,
          isRunning: true,
          timerEndsAt: s.timerEndsAt,
          currentBlock: s.currentBlock,
        });
        set({
          remainingSeconds: timer.remainingSeconds,
          isRunning: timer.isRunning,
          timerEndsAt: timer.timerEndsAt,
        });
      },

      setRunning: (running) => {
        set((s) => {
          if (!running) {
            const remaining =
              s.timerEndsAt != null
                ? Math.max(0, Math.ceil((s.timerEndsAt - Date.now()) / 1000))
                : s.remainingSeconds;
            // endsAt は残す（手動一時停止でも Push を殺さない）
            return {
              isRunning: false,
              remainingSeconds: remaining,
            };
          }
          // 既存の未来 endsAt があれば延長せず再利用
          if (s.timerEndsAt != null && s.timerEndsAt > Date.now()) {
            return {
              isRunning: true,
              timerEndsAt: s.timerEndsAt,
              remainingSeconds: Math.max(
                0,
                Math.ceil((s.timerEndsAt - Date.now()) / 1000)
              ),
            };
          }
          return {
            isRunning: true,
            timerEndsAt: buildTimerEndsAt(s.remainingSeconds),
          };
        });
        if (running) kickFreeTimePushFromStore(get);
      },

      syncTimerFromWallClock: () => {
        const s = get();
        const timer = reconcileSessionTimer({
          remainingSeconds: s.remainingSeconds,
          isRunning: s.isRunning,
          timerEndsAt: s.timerEndsAt,
          currentBlock: s.currentBlock,
        });
        if (
          timer.remainingSeconds !== s.remainingSeconds ||
          timer.isRunning !== s.isRunning ||
          timer.timerEndsAt !== s.timerEndsAt
        ) {
          set({
            remainingSeconds: timer.remainingSeconds,
            isRunning: timer.isRunning,
            timerEndsAt: timer.timerEndsAt,
          });
        }
        // 通知タップ復帰など: 期限切れの休憩を完了待ちへ進める
        const after = get();
        if (
          after.currentBlock?.type === "reward" &&
          !after.isRunning &&
          after.remainingSeconds <= 0 &&
          (after.restFirstExtensionActive ||
            after.restFirstSpecialFreeTimeOnly ||
            (after.restFirstPath && !after.isStudying) ||
            // 勉強中の自由時間（/session）も同様
            (after.isStudying && after.currentBlock.id.startsWith("v4-free")))
        ) {
          get().completeRewardBlock();
        }
      },

      addDailyRecord: (studyMinutes, unlockedMinutes, desireLabel) => {
        const today = todayStrJST();
        set((s) => ({
          // 同日の再登録で分が減らないよう max-merge
          dailyRecords: mergeDailyRecordsPreferMax(s.dailyRecords, [
            {
              date: today,
              studyMinutes,
              unlockedMinutes,
              desireLabel,
            },
          ]),
        }));
      },

      recordSessionReflection: ({ outcome, note }) => {
        const s = get();
        const now = new Date().toISOString();
        const row: SessionReflection = {
          id: createSessionReflectionId(),
          date: todayStrJST(),
          recordedAt: now,
          outcome,
          note: clampSessionNote(note ?? ""),
          studyMinutes: Math.max(0, Math.floor(s.plan?.studyDoneMinutes ?? 0)),
        };
        set({
          sessionReflections: mergeSessionReflectionsPreferNewest(
            s.sessionReflections,
            [row]
          ),
          awaitingSessionReflection: false,
        });
      },

      skipSessionReflection: () => {
        set({ awaitingSessionReflection: false });
      },

      resetSession: () => {
        const s = get();
        const { cosmos } = takePendingStudyCommit(s);
        void cancelCrisisNoReturnNotification();
        void cancelCrisisExtendNotification();
        set({
          cosmos,
          studyingStageBaseline: null,
          pendingStudyCompletionReward: null,
          plan: null,
          currentBlock: null,
          sessionPhase: null,
          routeExtensionSession: false,
          restFirstPath: false,
          restFirstSpecialFreeTimeOnly: false,
          freeTimeAwaitingContinue: false,
          freeTimeCompletedMinutes: 0,
          freeTimeContinueMode: null,
          restFirstExtensionActive: false,
          freeTimeExtensionCount: 0,
          isStudying: false,
          studyingStartedAt: null,
          studyingElapsedSeconds: 0,
          awaitingSessionReflection: false,
          ...clearStudyTimerFields(),
          ...clearTimerFields(),
        });
      },

      finishOpenEndedSession: () => {
        const s = get();
        if (!s.plan?.openEnded) return;
        const plan = finalizeOpenEndedPlan(
          s.plan,
          s.currentBlock,
          s.remainingSeconds
        );
        set({
          plan,
          currentBlock: null,
          sessionPhase: null,
          routeExtensionSession: false,
          ...clearTimerFields(),
        });
      },

      extendRoute: (additionalTotal = ROUTE_EXTENSION_MINUTES) => {
        const s = get();
        if (!s.plan) return;
        set({ plan: extendDailyPlan(s.plan, additionalTotal) });
      },

      extendRouteAndContinue: (additionalTotal = ROUTE_EXTENSION_MINUTES) => {
        const s = get();
        if (!s.plan) return;

        const extended = extendDailyPlan(s.plan, additionalTotal);
        const studyBlock = createExtensionStudyBlock(
          extended,
          s.profile,
          s.todaySubjectIds,
          additionalTotal
        );
        if (!studyBlock) return;

        set({
          plan: extended,
          routeExtensionSession: true,
          ...startBlock(studyBlock, false),
          sessionPhase: "study",
        });
      },

      resetAll: () =>
        set({ ...initialState, setupLockedAt: null, profile: defaultProfile() }),

      setSubjects: (subjects) =>
        set((s) => {
          const valid = sanitizeSubjects(
            subjects.filter((sub) => sub.name.trim())
          );
          return {
            profile: withStableProfile(s.profile, { subjects: valid }),
          };
        }),

      markBigBangSeen: () =>
        set((s) => ({
          cosmos: {
            ...s.cosmos,
            bigBangSeenAt: s.cosmos.bigBangSeenAt ?? new Date().toISOString(),
          },
        })),

      selectCosmosPlanet: (id) =>
        set((s) => ({
          cosmos: selectActivePlanet(s.cosmos, id),
        })),

      rebuildCosmosPlanet: (id) =>
        set((s) => ({
          cosmos: rebuildPlanet(s.cosmos, id),
        })),

      setStudyPickupReservation: (reservation) =>
        set({
          studyPickup: reservation,
          // 新規／更新予約は完了待ちを解除（残っているとホームで未予約扱いになり同期が壊れる）
          studyPickupAwaitingContinue: false,
        }),

      setStudyPickupTasks: (rows) => {
        const normalized = normalizeAfterTaskRows(rows);
        // ユーザー操作は force（ホーム戻りでの明示クリア含む）
        syncStudyPickupTasksSideEffects(normalized, { force: true });
        set({ studyPickupTasks: normalized });
      },

      rememberStudyBooking: ({ hour, minute, tasks }) =>
        set({
          studyBookingMemory: buildStudyBookingMemory({ hour, minute, tasks }),
        }),

      setStudyPickupAwaitingContinue: (value) =>
        set({ studyPickupAwaitingContinue: value }),

      recordStudyStart: (row) =>
        set((s) => ({
          studyStarts: mergeStudyStartsById(s.studyStarts, [row]),
        })),
}));

export { formatTime } from "@/lib/timeFormat";
