import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./env";

/** Cron / Push dispatch 用。SERVICE_ROLE が無い場合は null */
export function createServiceClient() {
  const { url } = getSupabaseConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
