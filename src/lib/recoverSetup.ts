import { fetchCloudWithRetry } from "@/lib/cloudFetch";
import {
  hasSetupInfo,
  isCloudSetupLocked,
  isSetupLockedForUser,
  loadLocalProfileBackup,
  loadLocalStateBackup,
  lockSetupPermanently,
} from "@/lib/onboardingGate";
import { enforceSetupLock } from "@/lib/userData";
import {
  mergeSetupProfileIntoStore,
  persistSessionSnapshot,
  pickCloudStateFromStore,
} from "@/lib/sessionRestore";
import { persistSetupLocallyAndSyncInBackground } from "@/lib/setupPersistence";
import { CloudAppState } from "@/lib/types";

function persistRecovered(uid: string, state: CloudAppState): void {
  mergeSetupProfileIntoStore(state);
  persistSessionSnapshot(uid);
  const locked = enforceSetupLock(pickCloudStateFromStore());
  if (isCloudSetupLocked(locked)) {
    lockSetupPermanently(uid);
  }
}

/**
 * 設定済みユーザーの学年・科目をローカル／クラウドから復旧する。
 * 復旧できたら true（クラウド同期は裏で実行）。
 */
export async function recoverSetupState(uid: string): Promise<boolean> {
  const profileBackup = loadLocalProfileBackup(uid);
  if (profileBackup) {
    persistRecovered(
      uid,
      enforceSetupLock({
        ...pickCloudStateFromStore(),
        profile: profileBackup.profile,
        setupLockedAt: profileBackup.setupLockedAt,
        todayMinutes: profileBackup.todayMinutes,
        todaySubjectIds: profileBackup.todaySubjectIds,
      })
    );
    persistSetupLocallyAndSyncInBackground(uid);
    return true;
  }

  const backup = loadLocalStateBackup(uid);
  if (backup && hasSetupInfo(backup.profile)) {
    persistRecovered(uid, backup);
    persistSetupLocallyAndSyncInBackground(uid);
    return true;
  }

  const cloud = await fetchCloudWithRetry(isSetupLockedForUser(uid) ? 3 : 2);
  if (cloud && hasSetupInfo(cloud.profile)) {
    persistRecovered(uid, cloud);
    persistSetupLocallyAndSyncInBackground(uid);
    return true;
  }

  return false;
}
