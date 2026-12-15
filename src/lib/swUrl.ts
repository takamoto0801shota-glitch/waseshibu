import { getClientBuildId } from "@/lib/bootRecovery";

/** SW をビルド ID 付きで登録し、更新が当たりやすくする */
export function getServiceWorkerUrl(): string {
  const bid = getClientBuildId() || "dev";
  return `/sw.js?bid=${encodeURIComponent(bid)}`;
}
