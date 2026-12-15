export function getVapidConfig() {
  // サーバーは実行時 env を優先（NEXT_PUBLIC_ はビルド時埋め込みで欠けることがある）
  const publicKey =
    process.env.VAPID_PUBLIC_KEY ??
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ??
    "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  const subject =
    process.env.VAPID_SUBJECT ?? "mailto:astrofocus@example.com";
  return { publicKey, privateKey, subject };
}

export function isVapidConfigured(): boolean {
  const { publicKey, privateKey } = getVapidConfig();
  return Boolean(publicKey && privateKey);
}
