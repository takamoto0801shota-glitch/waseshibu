import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { getVapidConfig, isVapidConfigured } from "@/lib/push/vapid";

/** 公開鍵のみ返す（秘密鍵は絶対に返さない） */
export async function GET() {
  if (!isVapidConfigured()) {
    return NextResponse.json(
      { error: "VAPID is not configured", publicKey: null },
      { status: 503 }
    );
  }
  const { publicKey } = getVapidConfig();
  return NextResponse.json({ publicKey });
}

/** 互換: 認証不要で公開鍵のみ */
export async function POST() {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  return GET();
}
