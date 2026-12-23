import { enforceSetupLock } from "@/lib/userData";
import {
  mergeCosmosProgressPreferMax,
  mergeDailyRecordsPreferMax,
} from "@/lib/progressPersist";
import { wasSessionContinueRecentlyDismissed } from "@/lib/homeNavigation";
import {
  mergeStudyBookingMemoryPreferNewest,
  normalizeStudyBookingMemory,
} from "@/lib/studyBookingMemory";
import { mergeStudyStartsById } from "@/lib/studyStarts";
import { preferCompleteAfterTaskRows } from "@/lib/studyPickupTasksSync";
import { CloudAppState } from "@/lib/types";

function sessionProgress(state: CloudAppState): number {
  if (!state.plan) return 0;
  return (
    state.plan.studyDoneMinutes +
    state.plan.rewardDoneMinutes +
    state.plan.sessionCount
  );
}

export function hasSessionData(state: CloudAppState): boolean {
  return !!(
    state.isStudying ||
    state.freeTimeAwaitingContinue ||
    state.restFirstPath ||
    state.restFirstExtensionActive ||
    state.restFirstSpecialFreeTimeOnly ||
    state.currentBlock ||
    state.studyPickup ||
    state.studyPickupAwaitingContinue ||
    (state.plan &&
      ((state.plan.log?.length ?? 0) > 0 ||
        state.plan.studyDoneMinutes > 0 ||
        state.plan.rewardDoneMinutes > 0 ||
        state.plan.v4Studying))
  );
}

/** 経過時間／勉強タイマーが実際に動いている（自由時間で一時停止中は含まない） */
export function isLiveStudyingSession(
  state: Pick<CloudAppState, "isStudying" | "studyingStartedAt">
): boolean {
  return !!state.isStudying && state.studyingStartedAt != null;
}

/**
 * 休憩／自由時間タイマーが壁時計上まだ生きているか。
 * 空クラウド hydrate で消さないための判定（勉強の isLiveStudyingSession と対）。
 */
export function isLiveFreeTimeTimer(
  state: Pick<
    CloudAppState,
    "currentBlock" | "timerEndsAt" | "isRunning" | "remainingSeconds"
  >
): boolean {
  if (state.currentBlock?.type !== "reward") return false;
  if (state.timerEndsAt != null && state.timerEndsAt > Date.now()) return true;
  return !!state.isRunning && (state.remainingSeconds ?? 0) > 0;
}

/** plan とストアの科目選択を一本化 */
export function resolveTodaySubjectIds(state: CloudAppState): string[] {
  if (state.plan?.todaySubjectIds?.length) {
    return state.plan.todaySubjectIds;
  }
  return state.todaySubjectIds ?? [];
}

/** 保存直前に科目・プラン・タイムスタンプを揃える */
export function bindSessionSnapshot(state: CloudAppState): CloudAppState {
  const todaySubjectIds = resolveTodaySubjectIds(state);
  const subjectsDeferred =
    state.subjectsDeferred ?? state.plan?.subjectsDeferred ?? false;
  const plan = state.plan
    ? { ...state.plan, todaySubjectIds, subjectsDeferred }
    : null;

  return enforceSetupLock({
    ...state,
    plan,
    todaySubjectIds,
    subjectsDeferred,
    sessionSavedAt: Date.now(),
  });
}

/** hydrate 時: タイムスタンプ未付与のライブストアがクラウドより進んでいるか */
export function isLiveStoreSessionNewer(
  memory: CloudAppState,
  other: CloudAppState
): boolean {
  // 稼働中の勉強は休憩完了待ちより常に新しい（復元で時計を潰さない）
  if (isLiveStudyingSession(memory) && !isLiveStudyingSession(other)) {
    return true;
  }
  if (!isLiveStudyingSession(memory) && isLiveStudyingSession(other)) {
    return false;
  }
  // 稼働中の休憩タイマーは空／アイドル他方より常に新しい
  if (isLiveFreeTimeTimer(memory) && !isLiveFreeTimeTimer(other)) {
    return true;
  }
  if (!isLiveFreeTimeTimer(memory) && isLiveFreeTimeTimer(other)) {
    return false;
  }
  if (memory.currentBlock) {
    if (!other.currentBlock) return true;
    return isBackupSessionNewer(memory, other);
  }
  const memTs = memory.sessionSavedAt ?? 0;
  if (memTs > 0) return isBackupSessionNewer(memory, other);
  if (!hasSessionData(other)) return hasSessionData(memory);
  return sessionProgress(memory) > sessionProgress(other);
}

/** バックアップの方が新しいセッションか */
export function isBackupSessionNewer(
  backup: CloudAppState,
  current: CloudAppState
): boolean {
  // 稼働中の勉強を、古い休憩完了待ち／延長フラグで上書きしない
  if (isLiveStudyingSession(current) && !isLiveStudyingSession(backup)) {
    return false;
  }
  if (isLiveStudyingSession(backup) && !isLiveStudyingSession(current)) {
    return true;
  }
  // 稼働中の休憩タイマーを、新しいタイムスタンプの空クラウドで消さない
  if (isLiveFreeTimeTimer(current) && !isLiveFreeTimeTimer(backup)) {
    return false;
  }
  if (isLiveFreeTimeTimer(backup) && !isLiveFreeTimeTimer(current)) {
    return true;
  }

  const backupTs = backup.sessionSavedAt ?? 0;
  const currentTs = current.sessionSavedAt ?? 0;

  if (backupTs > 0 || currentTs > 0) {
    if (backupTs !== currentTs) return backupTs > currentTs;
  } else if (sessionProgress(backup) !== sessionProgress(current)) {
    return sessionProgress(backup) > sessionProgress(current);
  } else if (!!backup.currentBlock !== !!current.currentBlock) {
    return !!backup.currentBlock;
  }

  if (!backup.currentBlock || !current.currentBlock) {
    return sessionProgress(backup) > sessionProgress(current);
  }

  if (backup.currentBlock.id !== current.currentBlock.id) {
    return sessionProgress(backup) > sessionProgress(current);
  }

  const backupRemaining = backup.remainingSeconds ?? 0;
  const currentRemaining = current.remainingSeconds ?? 0;
  return backupRemaining < currentRemaining;
}

/** 複数ソースから最新のセッション状態を選ぶ */
export function pickNewestSessionState(
  ...states: (CloudAppState | null | undefined)[]
): CloudAppState | null {
  const candidates = states.filter(
    (state): state is CloudAppState => !!state && hasSessionData(state)
  );
  if (candidates.length === 0) return null;

  return candidates.reduce((best, candidate) =>
    isBackupSessionNewer(candidate, best) ? candidate : best
  );
}

/** ベース状態に最新セッションをマージ */
export function mergeWithNewestSession(
  base: CloudAppState,
  ...sessions: (CloudAppState | null | undefined)[]
): CloudAppState {
  const newest = pickNewestSessionState(...sessions);
  if (!newest) return base;
  if (!hasSessionData(base) || isBackupSessionNewer(newest, base)) {
    return applyBackupSession(base, newest);
  }
  // タイムスタンプでは base が新しいでも、相手側の休憩完了待ち／延長を消さない
  // ただしドック等でユーザーが完了待ちを捨てた直後は復活させない
  // 稼働中の勉強があるときは休憩完了待ちを復活させて時計を潰さない
  if (
    !base.freeTimeAwaitingContinue &&
    !base.restFirstExtensionActive &&
    !base.restFirstSpecialFreeTimeOnly &&
    !base.studyPickupAwaitingContinue &&
    (newest.freeTimeAwaitingContinue ||
      newest.restFirstExtensionActive ||
      newest.restFirstSpecialFreeTimeOnly ||
      newest.studyPickupAwaitingContinue)
  ) {
    if (wasSessionContinueRecentlyDismissed()) return base;
    if (isLiveStudyingSession(base)) return base;
    return applyBackupSession(base, newest);
  }
  return base;
}

/** セッション関連フィールドをバックアップ側で上書き */
export function applyBackupSession(
  base: CloudAppState,
  backup: CloudAppState
): CloudAppState {
  const todaySubjectIds = resolveTodaySubjectIds(backup).length
    ? resolveTodaySubjectIds(backup)
    : resolveTodaySubjectIds(base);
  const planSource = backup.plan ?? base.plan;
  const pickBool = (b: boolean | undefined, a: boolean | undefined) =>
    b !== undefined ? b : (a ?? false);
  const pickNum = (b: number | undefined, a: number | undefined, fallback = 0) =>
    b !== undefined ? b : (a ?? fallback);

  const isStudying = pickBool(backup.isStudying, base.isStudying);
  const studyingStartedAt =
    backup.studyingStartedAt !== undefined
      ? backup.studyingStartedAt
      : (base.studyingStartedAt ?? null);
  const liveStudying = isLiveStudyingSession({ isStudying, studyingStartedAt });

  // 稼働中の勉強では currentBlock:null を明示できるよう、?? で旧 reward を残さない
  const currentBlock = liveStudying
    ? null
    : backup.currentBlock !== undefined
      ? backup.currentBlock
      : base.currentBlock;

  return enforceSetupLock({
    ...base,
    plan: planSource ? { ...planSource, todaySubjectIds } : null,
    currentBlock,
    sessionPhase: liveStudying
      ? null
      : (backup.sessionPhase ?? base.sessionPhase),
    remainingSeconds: liveStudying
      ? 0
      : (backup.remainingSeconds ?? base.remainingSeconds),
    isRunning: liveStudying
      ? false
      : (backup.isRunning ?? base.isRunning),
    timerEndsAt: liveStudying
      ? null
      : (backup.timerEndsAt ?? base.timerEndsAt ?? null),
    routeExtensionSession: liveStudying
      ? false
      : pickBool(backup.routeExtensionSession, base.routeExtensionSession),
    isStudying,
    studyingStartedAt,
    studyingElapsedSeconds: pickNum(
      backup.studyingElapsedSeconds,
      base.studyingElapsedSeconds
    ),
    studyTimingMode:
      backup.studyTimingMode !== undefined
        ? backup.studyTimingMode
        : (base.studyTimingMode ?? null),
    studyTimerDurationMinutes:
      backup.studyTimerDurationMinutes !== undefined
        ? backup.studyTimerDurationMinutes
        : (base.studyTimerDurationMinutes ?? null),
    studyTimerRemainingSeconds:
      backup.studyTimerRemainingSeconds !== undefined
        ? backup.studyTimerRemainingSeconds
        : (base.studyTimerRemainingSeconds ?? null),
    studyTimerEndsAt:
      backup.studyTimerEndsAt !== undefined
        ? backup.studyTimerEndsAt
        : (base.studyTimerEndsAt ?? null),
    studyTimerEnded: pickBool(backup.studyTimerEnded, base.studyTimerEnded),
    restFirstPath: liveStudying
      ? false
      : pickBool(backup.restFirstPath, base.restFirstPath),
    restFirstSpecialFreeTimeOnly: liveStudying
      ? false
      : pickBool(
          backup.restFirstSpecialFreeTimeOnly,
          base.restFirstSpecialFreeTimeOnly
        ),
    freeTimeAwaitingContinue: liveStudying
      ? false
      : pickBool(backup.freeTimeAwaitingContinue, base.freeTimeAwaitingContinue),
    freeTimeCompletedMinutes: pickNum(
      backup.freeTimeCompletedMinutes,
      base.freeTimeCompletedMinutes
    ),
    freeTimeContinueMode: liveStudying
      ? null
      : backup.freeTimeContinueMode !== undefined
        ? backup.freeTimeContinueMode
        : (base.freeTimeContinueMode ?? null),
    restFirstExtensionActive: liveStudying
      ? false
      : pickBool(backup.restFirstExtensionActive, base.restFirstExtensionActive),
    freeTimeExtensionCount: pickNum(
      backup.freeTimeExtensionCount,
      base.freeTimeExtensionCount
    ),
    todaySubjectIds,
    todayStudyTension: backup.todayStudyTension ?? base.todayStudyTension,
    cosmos: mergeCosmosProgressPreferMax(base.cosmos, backup.cosmos),
    dailyRecords: mergeDailyRecordsPreferMax(
      base.dailyRecords,
      backup.dailyRecords
    ),
    studyStarts: mergeStudyStartsById(base.studyStarts, backup.studyStarts),
    pendingStudyCompletionReward:
      backup.pendingStudyCompletionReward !== undefined
        ? backup.pendingStudyCompletionReward
        : (base.pendingStudyCompletionReward ?? null),
    studyPickup:
      backup.studyPickup !== undefined
        ? backup.studyPickup
        : (base.studyPickup ?? null),
    studyPickupTasks: preferCompleteAfterTaskRows(
      backup.studyPickupTasks,
      base.studyPickupTasks
    ),
    studyPickupAwaitingContinue: pickBool(
      backup.studyPickupAwaitingContinue,
      base.studyPickupAwaitingContinue
    ),
    studyBookingMemory: mergeStudyBookingMemoryPreferNewest(
      normalizeStudyBookingMemory(backup.studyBookingMemory),
      normalizeStudyBookingMemory(base.studyBookingMemory)
    ),
    sessionSavedAt: Math.max(
      backup.sessionSavedAt ?? 0,
      base.sessionSavedAt ?? 0
    ),
  });
}
