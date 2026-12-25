import {
  resolveBootstrapUid,
  resolveKnownAuthUid,
  loadLocalStateBackup,
  loadLocalProfileBackup,
  hasSetupInfo,
  isCloudSetupLocked,
  isSetupLockedForUser,
  lockSetupPermanently,
} from "@/lib/onboardingGate";
import {
  mergeSetupProfileIntoStore,
  pickCloudStateFromStore,
  tryRestoreSessionFromBackup,
} from "@/lib/sessionRestore";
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
import { mergeStudyStartsById } from "@/lib/studyStarts";
import {
  mergeCosmosProgressPreferMax,
  mergeDailyRecordsPreferMax,
} from "@/lib/progressPersist";
import { enforceSetupLock } from "@/lib/userData";
import { useAppStore } from "@/store/useAppStore";

/** localStorage に進行中セッションがあるか */
export function hasLocalSessionBackup(uid: string): boolean {
  const backup = loadLocalStateBackup(uid);
  return !!(
    backup?.currentBlock ||
    backup?.plan ||
    backup?.isStudying ||
    backup?.freeTimeAwaitingContinue ||
    backup?.restFirstPath ||
    backup?.restFirstExtensionActive ||
    backup?.restFirstSpecialFreeTimeOnly ||
    backup?.studyPickup ||
    backup?.studyPickupAwaitingContinue
  );
}

/** 端末内データだけで UI を先に出せるか（クラウド待ち不要） */
export function canUnlockUiFromLocal(uid: string): boolean {
  const backup = loadLocalStateBackup(uid);
  return (
    hasLocalSessionBackup(uid) ||
    !!loadLocalProfileBackup(uid) ||
    !!(backup && hasSetupInfo(backup.profile)) ||
    hasSetupInfo(pickCloudStateFromStore().profile) ||
    isSetupLockedForUser(uid)
  );
}

/** プロフィール専用バックアップをストアへ反映 */
export function applyLocalProfileBackup(uid: string): boolean {
  const profileBackup = loadLocalProfileBackup(uid);
  if (profileBackup) {
    mergeSetupProfileIntoStore(
      enforceSetupLock({
        ...pickCloudStateFromStore(),
        profile: profileBackup.profile,
        setupLockedAt: profileBackup.setupLockedAt,
        todayMinutes: profileBackup.todayMinutes,
        todaySubjectIds: profileBackup.todaySubjectIds,
      })
    );
    lockSetupPermanently(uid);
    return true;
  }

  const backup = loadLocalStateBackup(uid);
  if (!backup || !hasSetupInfo(backup.profile)) return false;
  mergeSetupProfileIntoStore(backup);
  if (isCloudSetupLocked(enforceSetupLock(backup))) {
    lockSetupPermanently(uid);
  }
  return true;
}

/**
 * セッション有無に関わらず、端末バックアップの宇宙・記録をストアへ合流する。
 * 空クラウド hydrate 前に呼ぶことで、進捗が消えるのを防ぐ。
 */
export function applyLocalProgressBackup(uid: string): boolean {
  const backup = loadLocalStateBackup(uid);
  const archivedCosmos = loadArchivedCosmosProgress(uid);
  const archivedRecords = loadArchivedDailyRecords(uid);
  const archivedStarts = loadArchivedStudyStarts(uid);
  if (
    !backup &&
    !archivedCosmos &&
    archivedRecords.length === 0 &&
    archivedStarts.length === 0
  ) {
    return false;
  }
  const current = pickCloudStateFromStore();
  const cosmos = mergeCosmosProgressPreferMax(
    current.cosmos,
    backup?.cosmos,
    archivedCosmos
  );
  const dailyRecords = mergeDailyRecordsPreferMax(
    current.dailyRecords,
    backup?.dailyRecords,
    archivedRecords
  );
  const studyStarts = mergeStudyStartsById(
    current.studyStarts,
    backup?.studyStarts,
    archivedStarts
  );
  useAppStore.setState({ cosmos, dailyRecords, studyStarts });
  archiveCosmosProgress(uid, cosmos);
  archiveDailyRecords(uid, dailyRecords);
  archiveStudyStarts(uid, studyStarts);
  return true;
}

/** マウント前に localStorage から即復元（読み込み画面を出さない） */
export function bootstrapSessionFromLocalStorage(uid?: string | null): boolean {
  const resolvedUid = resolveBootstrapUid(uid);
  if (!resolvedUid) return false;
  applyLocalProgressBackup(resolvedUid);
  return applyLocalSessionBackup(resolvedUid);
}

/** localStorage に復元可能なセッションがあるか */
export function hasRestorableLocalSession(uid?: string | null): boolean {
  const resolvedUid = resolveBootstrapUid(uid);
  if (!resolvedUid) return false;
  return hasLocalSessionBackup(resolvedUid);
}

/** 復元を試み、ストアに plan または currentBlock があれば true */
export function attemptSessionRestore(uid?: string | null): boolean {
  const resolvedUid = resolveBootstrapUid(uid);
  if (!resolvedUid) return false;
  applyLocalProfileBackup(resolvedUid);
  applyLocalProgressBackup(resolvedUid);
  applyLocalSessionBackup(resolvedUid);
  return tryRestoreSessionFromBackup(resolvedUid);
}

/** 認証前でも試せる同期ブートストラップ（直近 uid のバックアップ） */
export function tryBootstrapActiveSession(uid?: string | null): boolean {
  const resolvedUid = resolveBootstrapUid(uid);
  if (!resolvedUid) return false;
  if (!hasLocalSessionBackup(resolvedUid)) {
    applyLocalProgressBackup(resolvedUid);
    return false;
  }
  applyLocalProfileBackup(resolvedUid);
  applyLocalProgressBackup(resolvedUid);
  return tryRestoreSessionFromBackup(resolvedUid);
}

/** セッションのみ復元（プロフィールは維持・新しい方を優先） */
export function applyLocalSessionBackup(uid: string): boolean {
  applyLocalProgressBackup(uid);
  const backup = loadLocalStateBackup(uid);
  if (
    !backup?.currentBlock &&
    !backup?.plan &&
    !backup?.isStudying &&
    !backup?.freeTimeAwaitingContinue &&
    !backup?.restFirstExtensionActive &&
    !backup?.restFirstSpecialFreeTimeOnly &&
    !backup?.studyPickup &&
    !backup?.studyPickupAwaitingContinue
  ) {
    return false;
  }

  applyLocalProfileBackup(uid);
  return tryRestoreSessionFromBackup(uid);
}

/** 起動直後にプロフィール＋セッションを端末から復元（認証済み uid のみ） */
export function instantBootstrapFromLocalStorage(uid?: string | null): string | null {
  const resolvedUid = resolveKnownAuthUid(uid);
  if (!resolvedUid) return null;
  try {
    applyLocalProfileBackup(resolvedUid);
    applyLocalProgressBackup(resolvedUid);
    applyLocalSessionBackup(resolvedUid);
  } catch {
    return null;
  }
  return resolvedUid;
}
