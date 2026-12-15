import {
  hasSetupInfo,
  saveLocalProfileBackup,
  saveLocalStateBackup,
} from "@/lib/onboardingGate";
import { shouldPersistAppData } from "@/lib/guestMode";
import {
  persistSessionSnapshot,
  pickCloudStateFromStore,
} from "@/lib/sessionRestore";
import { bindSessionSnapshot } from "@/lib/sessionSnapshot";
import { enforceSetupLock } from "@/lib/userData";
import { saveUserDataViaApi } from "@/lib/userDataClient";

/** 学年・科目を含む状態をすぐ localStorage に保存 */
export function persistProfileSnapshot(uid: string): void {
  if (!shouldPersistAppData()) return;
  const state = enforceSetupLock(bindSessionSnapshot(pickCloudStateFromStore()));
  saveLocalProfileBackup(uid, state);
  saveLocalStateBackup(uid, state);
}

/** 復旧・完了直後にクラウドへ同期（失敗してもローカルは維持） */
export async function syncSetupProfileToCloud(): Promise<void> {
  const state = enforceSetupLock(bindSessionSnapshot(pickCloudStateFromStore()));
  if (!hasSetupInfo(state.profile)) return;
  await saveUserDataViaApi(state);
}

/** ローカル保存のみ（即時）＋クラウド同期は裏で実行 */
export function persistSetupLocallyAndSyncInBackground(uid: string): void {
  persistProfileSnapshot(uid);
  void syncSetupProfileToCloud().catch(() => {});
}

export async function persistAndSyncSetup(uid: string): Promise<void> {
  persistProfileSnapshot(uid);
  try {
    await syncSetupProfileToCloud();
  } catch {
    /* ローカル優先 */
  }
}

/** セッション有無にかかわらずバックアップを保存 */
export function persistAppSnapshot(uid: string): void {
  persistSessionSnapshot(uid);
}
