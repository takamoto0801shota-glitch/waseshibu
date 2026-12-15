import { hasSetupInfo } from "@/lib/onboardingGate";
import { pickLiveCloudState } from "@/lib/sessionRestore";
import { hasSessionData } from "@/lib/sessionSnapshot";
import { fetchUserDataFromApi } from "@/lib/userDataClient";
import type { SaveUserDataOptions } from "@/lib/userData";
import { CloudAppState } from "@/lib/types";

type CloudSyncFn = (
  state: CloudAppState,
  options?: SaveUserDataOptions
) => Promise<CloudAppState>;

/** 起動・復旧後のクラウド確認・同期を UI ブロックせず裏で実行 */
export function scheduleBackgroundCloudSync(syncToCloud: CloudSyncFn): void {
  void (async () => {
    try {
      const live = pickLiveCloudState();
      if (!hasSetupInfo(live.profile)) return;

      const remote = await fetchUserDataFromApi();
      const liveAfterFetch = pickLiveCloudState();
      const localSessionNewer =
        hasSessionData(liveAfterFetch) &&
        (!remote?.sessionSavedAt ||
          (liveAfterFetch.sessionSavedAt ?? 0) > remote.sessionSavedAt);

      if (!remote || !hasSetupInfo(remote.profile)) {
        await syncToCloud(liveAfterFetch);
      } else if (localSessionNewer) {
        await syncToCloud(liveAfterFetch);
      }
    } catch {
      const live = pickLiveCloudState();
      if (hasSetupInfo(live.profile)) {
        await syncToCloud(live).catch(() => {});
      }
    }
  })();
}
