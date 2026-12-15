/** サーバー実行時に読む（Railway Variables 変更後すぐ反映） */
export function getSupabaseConfig() {
  const url =
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    "";
  const anonKey =
    process.env.SUPABASE_ANON_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    "";
  return { url, anonKey };
}

export type SupabaseConfigErrorKey =
  | "login.configEnvMissing"
  | "login.configUrlPlaceholder"
  | "login.configKeyPlaceholder"
  | "login.configKeyInvalid";

export function validateSupabaseConfig(
  url: string,
  anonKey: string
): SupabaseConfigErrorKey | null {
  if (!url || !anonKey) {
    return "login.configEnvMissing";
  }
  if (url.includes("xxxxx") || url.includes("placeholder")) {
    return "login.configUrlPlaceholder";
  }
  if (anonKey.includes("...") || anonKey.length < 20) {
    return "login.configKeyPlaceholder";
  }
  const validKey =
    anonKey.startsWith("eyJ") || anonKey.startsWith("sb_publishable_");
  if (!validKey) {
    return "login.configKeyInvalid";
  }
  return null;
}
