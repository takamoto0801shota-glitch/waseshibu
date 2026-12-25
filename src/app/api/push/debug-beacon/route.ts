import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";

/**
 * 一時的な free-time Push 診断 beacon。
 * ログイン済みのクライアントから fire-and-forget で呼ばれ、Railway にだけ残す。
 * 未ログインの記録はしない。
 * 機密（subscription / endpoint / VAPID / user id）は受け取っても捨てる。
 */

const ALLOWED_KEYS = new Set([
  "stage",
  "value",
  "endsAt",
  "isFreeTime",
  "awaitingContinue",
  "intentionalHome",
  "nowMs",
  "permission",
  "permissionGranted",
  "hasSubscription",
  "currentGeneration",
  "capturedGeneration",
  "stale",
  "phase",
  "shortCircuit",
  "itemCount",
  "from",
  "to",
  "reason",
  "returned",
  "timerEndsAtNull",
  "timerEndsAt",
  "lastScheduledEndsAt",
  "epoch",
  "url",
  "method",
  "groupKey",
  "fireAt",
  "fireAtMin",
  "fireAtMax",
  "httpStatus",
  "ok",
  "okCount",
  "total",
  "skipCount",
  "error",
  "networkError",
  "clientAt",
]);

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    /* empty */
  }

  const safe: Record<string, string | number | boolean | null> = {};
  for (const [key, raw] of Object.entries(body)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (raw === null || raw === undefined) {
      safe[key] = null;
      continue;
    }
    if (typeof raw === "boolean" || typeof raw === "number") {
      safe[key] = raw;
      continue;
    }
    if (typeof raw === "string") {
      safe[key] = raw.slice(0, 120);
    }
  }

  const stage =
    typeof safe.stage === "string" ? safe.stage : "unknown";

  console.info("[push/debug-beacon]", {
    stage,
    ...safe,
    at: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true });
}
