import {
  hasSetupInfo,
  loadLocalProfileBackup,
  saveLocalProfileBackup,
  loadLocalStateBackup,
  saveLocalStateBackup,
} from "@/lib/onboardingGate";
import {
  applyBackupSession,
  bindSessionSnapshot,
  hasSessionData,
  isBackupSessionNewer,
  isLiveStoreSessionNewer,
  isLiveStudyingSession,
  mergeWithNewestSession,
  resolveTodaySubjectIds,
} from "@/lib/sessionSnapshot";
import {
  archiveCosmosProgress,
  loadArchivedCosmosProgress,
} from "@/lib/cosmos/archive";
import {
  archiveDailyRecords,
  loadArchivedDailyRecords,
} from "@/lib/dailyRecordsArchive";
import {
  archiveStudyStarts,
  loadArchivedStudyStarts,
} from "@/lib/studyStartsArchive";
import { mergeStudyStartsById, normalizeStudyStarts } from "@/lib/studyStarts";
import {
  mergeCosmosProgressPreferMax,
  mergeDailyRecordsPreferMax,
} from "@/lib/progressPersist";
import {
  mergeStudyBookingMemoryPreferNewest,
  normalizeStudyBookingMemory,
} from "@/lib/studyBookingMemory";
import { enforceSetupLock } from "@/lib/userData";
import { applyCloudStateToStore } from "@/lib/storeHydrate";
import { shouldPersistAppData } from "@/lib/guestMode";
import { resolveUserSelectedTodayTotal } from "@/lib/userTodayTotal";
import { CloudAppState } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";

function resolveBestProfile(
  ...sources: (CloudAppState | null | undefined)[]
): CloudAppState["profile"] | null {
  for (const source of sources) {
    if (source && hasSetupInfo(source.profile)) {
      return source.profile;
    }
  }
  return null;
}

function profileBackupAsState(
  profileBackup: NonNullable<ReturnType<typeof loadLocalProfileBackup>>
): CloudAppState {
  const current = pickCloudStateFromStore();
  return enforceSetupLock({
    ...current,
    profile: profileBackup.profile,
    setupLockedAt: profileBackup.setupLockedAt,
    todayMinutes: profileBackup.todayMinutes,
    todaySubjectIds: profileBackup.todaySubjectIds,
  });
}

/** クラウド・ローカル・メモリを統合（学年・科目は必ず最善を採用） */
export function mergeHydratedAppState(
  cloud: CloudAppState,
  backup: CloudAppState | null,
  inMemory: CloudAppState,
  uid?: string
): CloudAppState {
  const profileOnly =
    uid && loadLocalProfileBackup(uid)
      ? profileBackupAsState(loadLocalProfileBackup(uid)!)
      : null;

  let merged = enforceSetupLock(mergeCloudWithBackup(cloud, backup));
  merged = mergeWithNewestSession(merged, inMemory);

  // ホームで新規作成したプラン（未開始）を空クラウドや旧プランで消さない
  const freshPlanInMemory =
    inMemory.plan &&
    !inMemory.currentBlock &&
    !hasSessionData(inMemory);

  if (freshPlanInMemory) {
    merged = enforceSetupLock({
      ...merged,
      plan: inMemory.plan,
      todaySubjectIds: resolveTodaySubjectIds(inMemory),
      todayStudyTension: inMemory.todayStudyTension ?? merged.todayStudyTension,
      currentBlock: null,
      sessionPhase: inMemory.sessionPhase,
      remainingSeconds: inMemory.remainingSeconds,
      isRunning: inMemory.isRunning ?? false,
      timerEndsAt: inMemory.timerEndsAt ?? null,
      routeExtensionSession: inMemory.routeExtensionSession ?? false,
    });
  } else if (inMemory.plan && !merged.plan && !merged.currentBlock) {
    merged = enforceSetupLock({
      ...merged,
      plan: inMemory.plan,
      todaySubjectIds: resolveTodaySubjectIds(inMemory),
      todayStudyTension: inMemory.todayStudyTension ?? merged.todayStudyTension,
    });
  } else if (
    inMemory.currentBlock ||
    (hasSessionData(inMemory) &&
      (!hasSessionData(merged) || isLiveStoreSessionNewer(inMemory, merged)))
  ) {
    merged = applyBackupSession(merged, inMemory);
  }

  const bestProfile = resolveBestProfile(
    profileOnly,
    backup,
    cloud,
    merged,
    inMemory
  );
  if (bestProfile) {
    const profileSource = [profileOnly, backup, cloud, merged, inMemory].find(
      (source) => source && source.profile === bestProfile
    );
    merged = enforceSetupLock({
      ...merged,
      profile: bestProfile,
      setupLockedAt:
        profileSource?.setupLockedAt ??
        profileOnly?.setupLockedAt ??
        backup?.setupLockedAt ??
        merged.setupLockedAt ??
        null,
    });
  }

  // セッション有無に関わらず、宇宙・日次記録は全ソースの最大値を残す
  // （専用 archive も含め、空クラウドで消えないようにする）
  const archivedCosmos = uid ? loadArchivedCosmosProgress(uid) : null;
  const archivedRecords = uid ? loadArchivedDailyRecords(uid) : [];
  const cosmos = mergeCosmosProgressPreferMax(
    cloud.cosmos,
    backup?.cosmos,
    inMemory.cosmos,
    merged.cosmos,
    archivedCosmos
  );
  const dailyRecords = mergeDailyRecordsPreferMax(
    cloud.dailyRecords,
    backup?.dailyRecords,
    inMemory.dailyRecords,
    merged.dailyRecords,
    archivedRecords
  );
  const archivedStarts = uid ? loadArchivedStudyStarts(uid) : [];
  const studyStarts = mergeStudyStartsById(
    normalizeStudyStarts(cloud.studyStarts),
    normalizeStudyStarts(backup?.studyStarts),
    normalizeStudyStarts(inMemory.studyStarts),
    normalizeStudyStarts(merged.studyStarts),
    archivedStarts
  );
  const studyBookingMemory = mergeStudyBookingMemoryPreferNewest(
    normalizeStudyBookingMemory(cloud.studyBookingMemory),
    normalizeStudyBookingMemory(backup?.studyBookingMemory),
    normalizeStudyBookingMemory(inMemory.studyBookingMemory),
    normalizeStudyBookingMemory(merged.studyBookingMemory)
  );
  if (uid) {
    archiveCosmosProgress(uid, cosmos);
    archiveDailyRecords(uid, dailyRecords);
    archiveStudyStarts(uid, studyStarts);
  }

  return enforceSetupLock({
    ...merged,
    cosmos,
    dailyRecords,
    studyStarts,
    studyBookingMemory,
  });
}

/** ストアまたはバックアップからプロフィールを復元できるか */
export function restoreSetupFromLocal(
  uid: string,
  backup: CloudAppState | null = loadLocalStateBackup(uid)
): boolean {
  const profileBackup = loadLocalProfileBackup(uid);
  if (profileBackup) {
    mergeSetupProfileIntoStore(profileBackupAsState(profileBackup));
    return true;
  }
  if (backup && hasSetupInfo(backup.profile)) {
    mergeSetupProfileIntoStore(backup);
    saveLocalProfileBackup(uid, enforceSetupLock(backup));
    return true;
  }
  return hasSetupInfo(pickCloudStateFromStore().profile);
}

/** クラウドとバックアップをマージ（新しいセッションスナップショットを優先） */
export function mergeCloudWithBackup(
  cloud: CloudAppState,
  backup: CloudAppState | null
): CloudAppState {
  if (!backup) return cloud;

  // アイドル時（セッションなし）でも宇宙・記録が空クラウドで消えないように先に守る
  let merged = enforceSetupLock({
    ...cloud,
    cosmos: mergeCosmosProgressPreferMax(cloud.cosmos, backup.cosmos),
    dailyRecords: mergeDailyRecordsPreferMax(
      cloud.dailyRecords,
      backup.dailyRecords
    ),
    studyStarts: mergeStudyStartsById(cloud.studyStarts, backup.studyStarts),
  });

  if (!hasSetupInfo(merged.profile) && hasSetupInfo(backup.profile)) {
    merged = {
      ...merged,
      profile: backup.profile,
      setupLockedAt: backup.setupLockedAt ?? merged.setupLockedAt,
    };
  }

  if (!hasSessionData(backup)) return merged;
  if (!hasSessionData(merged) || isBackupSessionNewer(backup, merged)) {
    return applyBackupSession(merged, backup);
  }
  // クラウドが新しい扱いになっても、端末側の休憩完了待ち／延長タイマーを消さない
  // 稼働中の勉強があるときは休憩完了待ちを復活させて時計を潰さない
  if (
    !merged.freeTimeAwaitingContinue &&
    !merged.restFirstExtensionActive &&
    !merged.restFirstSpecialFreeTimeOnly &&
    !merged.studyPickupAwaitingContinue &&
    (backup.freeTimeAwaitingContinue ||
      backup.restFirstExtensionActive ||
      backup.restFirstSpecialFreeTimeOnly ||
      backup.studyPickupAwaitingContinue ||
      (backup.currentBlock?.type === "reward" &&
        (backup.restFirstPath || backup.restFirstExtensionActive)))
  ) {
    if (isLiveStudyingSession(merged)) return merged;
    return applyBackupSession(merged, backup);
  }
  return merged;
}

export function pickCloudStateFromStore(): CloudAppState {
  const s = useAppStore.getState();
  const userTotal =
    s.userSelectedTodayTotalMinutes > 0
      ? s.userSelectedTodayTotalMinutes
      : s.todayMinutes;
  return {
    setupLockedAt: s.setupLockedAt,
    profile: s.profile,
    todayMinutes: userTotal,
    userSelectedTodayTotalMinutes: userTotal,
    todayRewardMinutes: s.todayRewardMinutes,
    todayStudyTension: s.todayStudyTension,
    todaySubjectIds: s.todaySubjectIds,
    subjectsDeferred: s.subjectsDeferred,
    plan: s.plan,
    dailyRecords: s.dailyRecords,
    studyStarts: s.studyStarts,
    sessionReflections: s.sessionReflections,
    studyBookingMemory: s.studyBookingMemory,
    currentBlock: s.currentBlock,
    sessionPhase: s.sessionPhase,
    remainingSeconds: s.remainingSeconds,
    isRunning: s.isRunning,
    timerEndsAt: s.timerEndsAt,
    routeExtensionSession: s.routeExtensionSession,
    isStudying: s.isStudying,
    studyingStartedAt: s.studyingStartedAt,
    studyingElapsedSeconds: s.studyingElapsedSeconds,
    studyTimingMode: s.studyTimingMode,
    studyTimerDurationMinutes: s.studyTimerDurationMinutes,
    studyTimerRemainingSeconds: s.studyTimerRemainingSeconds,
    studyTimerEndsAt: s.studyTimerEndsAt,
    studyTimerEnded: s.studyTimerEnded,
    restFirstPath: s.restFirstPath,
    restFirstSpecialFreeTimeOnly: s.restFirstSpecialFreeTimeOnly,
    freeTimeAwaitingContinue: s.freeTimeAwaitingContinue,
    freeTimeCompletedMinutes: s.freeTimeCompletedMinutes,
    freeTimeContinueMode: s.freeTimeContinueMode,
    restFirstExtensionActive: s.restFirstExtensionActive,
    freeTimeExtensionCount: s.freeTimeExtensionCount,
    cosmos: s.cosmos,
    pendingStudyCompletionReward: s.pendingStudyCompletionReward,
    studyPickup: s.studyPickup,
    studyPickupTasks: s.studyPickupTasks,
    studyPickupAwaitingContinue: s.studyPickupAwaitingContinue,
  };
}

/** クラウド PUT 用: 進行中セッションのみ sessionSavedAt を付与 */
export function pickLiveCloudState(): CloudAppState {
  const raw = pickCloudStateFromStore();
  if (hasSessionData(raw) || raw.currentBlock) {
    return bindSessionSnapshot(raw);
  }
  return enforceSetupLock(raw);
}

/** 進行中の勉強セッションがあるか */
export function hasActiveSession(state?: CloudAppState): boolean {
  const s = state ?? pickCloudStateFromStore();
  return !!(s.plan && s.currentBlock);
}

/** localStorage からセッションだけ復元 */
export function tryRestoreSessionFromBackup(uid: string): boolean {
  const backup = loadLocalStateBackup(uid);
  if (!backup || !hasSessionData(backup)) return false;

  const current = enforceSetupLock(pickLiveCloudState());
  const safeBackup = enforceSetupLock(backup);

  if (
    hasSessionData(current) &&
    !isBackupSessionNewer(safeBackup, current)
  ) {
    useAppStore.getState().syncTimerFromWallClock();
    return true;
  }

  // 稼働中の勉強を古い休憩バックアップで潰さない
  if (
    isLiveStudyingSession(current) &&
    !isLiveStudyingSession(safeBackup)
  ) {
    useAppStore.getState().syncTimerFromWallClock();
    return true;
  }

  applyCloudStateToStore(mergeCloudWithBackup(current, safeBackup));
  useAppStore.getState().syncTimerFromWallClock();
  return true;
}

/** プロフィール設定のみマージ（セッションは維持） */
export function mergeSetupProfileIntoStore(state: CloudAppState): void {
  const locked = enforceSetupLock(state);
  const current = pickCloudStateFromStore();
  const userTotal = resolveUserSelectedTodayTotal({
    userSelectedTodayTotalMinutes: locked.userSelectedTodayTotalMinutes,
    todayMinutes: locked.todayMinutes,
    plan: current.plan ?? locked.plan,
  });

  useAppStore.setState({
    setupLockedAt: locked.setupLockedAt ?? current.setupLockedAt,
    profile: locked.profile,
    todayMinutes: userTotal,
    userSelectedTodayTotalMinutes: userTotal,
    todayRewardMinutes: locked.todayRewardMinutes,
    todayStudyTension:
      current.todayStudyTension ?? locked.todayStudyTension,
    todaySubjectIds:
      current.todaySubjectIds.length > 0
        ? current.todaySubjectIds
        : locked.todaySubjectIds,
    dailyRecords: mergeDailyRecordsPreferMax(
      current.dailyRecords,
      locked.dailyRecords
    ),
    studyStarts: mergeStudyStartsById(
      current.studyStarts,
      locked.studyStarts
    ),
    cosmos: mergeCosmosProgressPreferMax(current.cosmos, locked.cosmos),
  });
}

/** セッション変更をすぐ localStorage に保存 */
export function persistSessionSnapshot(uid: string): void {
  if (!shouldPersistAppData()) return;
  saveLocalStateBackup(uid, bindSessionSnapshot(pickCloudStateFromStore()));
}
