/**
 * 同じ端末の古い Push 購読を特定する。
 * UA のブラウザ版は変わるので、iPhone / Mac などの端末系統で見る。
 * iPhone UA は "like Mac OS X" を含むので、Macintosh 判定より先に見る。
 */

export type PushSubscriptionDeviceRow = {
  id: string;
  endpoint: string;
  user_agent: string | null;
};

export function pushSubscriptionDeviceKey(
  userAgent: string | null | undefined
): string | null {
  const ua = (userAgent ?? "").trim();
  if (!ua) return null;
  if (/iPhone/i.test(ua)) return "iphone";
  if (/iPad/i.test(ua)) return "ipad";
  if (/Android/i.test(ua)) return "android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macintosh";
  if (/Windows/i.test(ua)) return "windows";
  if (/Linux/i.test(ua)) return "linux";
  return `ua:${ua.slice(0, 200)}`;
}

/** 今の endpoint は残し、同じ端末系統の他行だけ返す */
export function selectStaleSameDeviceSubscriptionIds(input: {
  rows: PushSubscriptionDeviceRow[];
  currentEndpoint: string;
  currentUserAgent: string | null | undefined;
}): string[] {
  const currentKey = pushSubscriptionDeviceKey(input.currentUserAgent);
  if (!currentKey) return [];
  const currentEndpoint = input.currentEndpoint.trim();
  if (!currentEndpoint) return [];

  const ids: string[] = [];
  for (const row of input.rows) {
    if (!row.id) continue;
    if (row.endpoint === currentEndpoint) continue;
    if (pushSubscriptionDeviceKey(row.user_agent) !== currentKey) continue;
    ids.push(row.id);
  }
  return ids;
}
