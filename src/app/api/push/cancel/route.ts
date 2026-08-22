import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";

/** グループ単位で pending をキャンセル */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  let groupKey = "default";
  try {
    const body = (await request.json()) as { groupKey?: string };
    if (body.groupKey?.trim()) groupKey = body.groupKey.trim();
  } catch {
    /* default */
  }

  const { error } = await supabase
    .from("scheduled_pushes")
    .update({
      status: "cancelled",
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id)
    .eq("group_key", groupKey)
    .eq("status", "pending");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
