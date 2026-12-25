import { enforceSetupLock } from "@/lib/userData";
import {
  isLiveFreeTimeTimer,
  isLiveStudyingSession,
  resolveTodaySubjectIds,
} from "@/lib/sessionSnapshot";
import { reconcileSessionTimer } from "@/lib/sessionTimer";
import { resolveUserSelectedTodayTotal } from "@/lib/userTodayTotal";
import { normalizeCosmosProgress } from "@/lib/cosmos/progress";
import { normalizeStudyCompletionReward } from "@/lib/cosmos/studyCompletionReward";
import {
  archiveDailyRecords,
  loadArchivedDailyRecords,
} from "@/lib/dailyRecordsArchive";
import {
  mergeSessionReflectionsPreferNewest,
  normalizeSessionReflections,
} from "@/lib/sessionReflection";
import {
  mergeStudyBookingMemoryPreferNewest,
  normalizeStudyBookingMemory,
} from "@/lib/studyBookingMemory";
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
  hasFutureStudyPickupBooking,
  normalizeStudyPickupTasks,
} from "@/lib/studyPickup";
import {
  preferCompleteAfterTaskRows,
  syncStudyPickupTasksSideEffects,
} from "@/lib/studyPickupTasksSync";
import { readAfterTaskRows } from "@/lib/breakAfterTasks";
import { getCachedAuthUid } from "@/lib/onboardingGate";
import { CloudAppState } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";

/** クラウド／バックアップ状態を Zustand ストアへ反映 */
export function applyCloudStateToStore(state: CloudAppState): void {
  const locked = enforceSetupLock(state);
  const todaySubjectIds = resolveTodaySubjectIds(locked);
  const subjectsDeferred =
    locked.subjectsDeferred ?? locked.plan?.subjectsDeferred ?? false;
  const plan = locked.plan
    ? { ...locked.plan, todaySubjectIds, subjectsDeferred }
    : null;
  const remainingSeconds =
    locked.remainingSeconds ??
    (locked.currentBlock ? locked.currentBlock.durationMinutes * 60 : 0);
  const timer = reconcileSessionTimer({
    remainingSeconds,
    isRunning: locked.isRunning ?? false,
    timerEndsAt: locked.timerEndsAt ?? null,
    currentBlock: locked.currentBlock,
  });

  const incomingTasks = normalizeStudyPickupTasks(locked.studyPickupTasks);
  const current = useAppStore.getState();
  const currentTasks = current.studyPickupTasks;
  // タイマー終了後の復元などで空スナップショットが来ても、入力済み内容を消さない
  const studyPickupTasks = preferCompleteAfterTaskRows(
    incomingTasks,
    currentTasks,
    typeof window !== "undefined" ? readAfterTaskRows() : null
  );

  // 空クラウド／浅い hydrate で未来のお迎え予約を消さない（Push cancel の温床）
  const incomingPickup = locked.studyPickup ?? null;
  const keepLocalFuturePickup =
    !hasFutureStudyPickupBooking(incomingPickup) &&
    hasFutureStudyPickupBooking(current.studyPickup);
  const studyPickup = keepLocalFuturePickup
    ? current.studyPickup
    : incomingPickup;
  const studyPickupAwaitingContinue = keepLocalFuturePickup
    ? (current.studyPickupAwaitingContinue ?? false)
    : (locked.studyPickupAwaitingContinue ?? false);

  // 稼働中の休憩タイマーを空クラウドで消さない（ホームに飛ばされる／Push だけ残る原因）
  const keepLocalFreeTime =
    isLiveFreeTimeTimer(current) &&
    !isLiveFreeTimeTimer({
      currentBlock: locked.currentBlock,
      timerEndsAt: timer.timerEndsAt,
      isRunning: timer.isRunning,
      remainingSeconds: timer.remainingSeconds,
    }) &&
    !isLiveStudyingSession({
      isStudying: locked.isStudying ?? false,
      studyingStartedAt: locked.studyingStartedAt ?? null,
    });

  const uid = typeof window !== "undefined" ? getCachedAuthUid() : null;
  const archivedRecords = uid ? loadArchivedDailyRecords(uid) : [];
  const dailyRecords = mergeDailyRecordsPreferMax(
    current.dailyRecords,
    locked.dailyRecords,
    archivedRecords
  );
  if (uid) archiveDailyRecords(uid, dailyRecords);

  const archivedStarts = uid ? loadArchivedStudyStarts(uid) : [];
  const studyStarts = mergeStudyStartsById(
    current.studyStarts,
    normalizeStudyStarts(locked.studyStarts),
    archivedStarts
  );
  if (uid) archiveStudyStarts(uid, studyStarts);

  const sessionReflections = mergeSessionReflectionsPreferNewest(
    current.sessionReflections,
    normalizeSessionReflections(locked.sessionReflections)
  );
  const studyBookingMemory = mergeStudyBookingMemoryPreferNewest(
    current.studyBookingMemory,
    normalizeStudyBookingMemory(locked.studyBookingMemory)
  );

  useAppStore.setState({
    setupLockedAt: locked.setupLockedAt ?? null,
    profile: locked.profile,
    todayMinutes: resolveUserSelectedTodayTotal(locked),
    userSelectedTodayTotalMinutes: resolveUserSelectedTodayTotal(locked),
    todayRewardMinutes: locked.todayRewardMinutes ?? 0,
    todayStudyTension: locked.todayStudyTension ?? null,
    todaySubjectIds,
    subjectsDeferred,
    plan: keepLocalFreeTime ? current.plan ?? plan : plan,
    dailyRecords,
    studyStarts,
    sessionReflections,
    studyBookingMemory,
    currentBlock: keepLocalFreeTime ? current.currentBlock : locked.currentBlock,
    sessionPhase: keepLocalFreeTime
      ? current.sessionPhase
      : (locked.sessionPhase as string | null) === "mood_check"
        ? null
        : locked.sessionPhase,
    remainingSeconds: keepLocalFreeTime
      ? current.remainingSeconds
      : timer.remainingSeconds,
    isRunning: keepLocalFreeTime ? current.isRunning : timer.isRunning,
    timerEndsAt: keepLocalFreeTime ? current.timerEndsAt : timer.timerEndsAt,
    routeExtensionSession: locked.routeExtensionSession ?? false,
    isStudying: keepLocalFreeTime
      ? current.isStudying
      : (locked.isStudying ?? false),
    studyingStartedAt: keepLocalFreeTime
      ? current.studyingStartedAt
      : (locked.studyingStartedAt ?? null),
    studyingElapsedSeconds: locked.studyingElapsedSeconds ?? 0,
    studyTimingMode: locked.studyTimingMode ?? null,
    studyTimerDurationMinutes: locked.studyTimerDurationMinutes ?? null,
    studyTimerRemainingSeconds: locked.studyTimerRemainingSeconds ?? null,
    studyTimerEndsAt: locked.studyTimerEndsAt ?? null,
    studyTimerEnded: locked.studyTimerEnded ?? false,
    restFirstPath: keepLocalFreeTime
      ? current.restFirstPath
      : (locked.restFirstPath ?? false),
    restFirstSpecialFreeTimeOnly: keepLocalFreeTime
      ? current.restFirstSpecialFreeTimeOnly
      : (locked.restFirstSpecialFreeTimeOnly ?? false),
    freeTimeAwaitingContinue: keepLocalFreeTime
      ? current.freeTimeAwaitingContinue
      : (locked.freeTimeAwaitingContinue ?? false),
    freeTimeCompletedMinutes: locked.freeTimeCompletedMinutes ?? 0,
    freeTimeContinueMode: keepLocalFreeTime
      ? current.freeTimeContinueMode
      : (locked.freeTimeContinueMode ?? null),
    restFirstExtensionActive: keepLocalFreeTime
      ? current.restFirstExtensionActive
      : (locked.restFirstExtensionActive ?? false),
    freeTimeExtensionCount: locked.freeTimeExtensionCount ?? 0,
    cosmos: mergeCosmosProgressPreferMax(
      current.cosmos,
      normalizeCosmosProgress(locked.cosmos)
    ),
    pendingStudyCompletionReward: normalizeStudyCompletionReward(
      locked.pendingStudyCompletionReward
    ),
    studyPickup,
    studyPickupTasks,
    studyPickupAwaitingContinue,
  });
  syncStudyPickupTasksSideEffects(studyPickupTasks, { force: true });
}
