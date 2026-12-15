import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";

type ScheduleBody = {
  kind?: string;
  groupKey?: string;
  dedupeKey?: string;
  fireAt?: string | number;
  title?: string;
  body?: string;
  url?: string;
};

/** 終了時刻ベースの Push を予約（ログインユーザー自身のみ） */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  let body: ScheduleBody;
  try {
    body = (await request.json()) as ScheduleBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const kind = body.kind?.trim();
  const dedupeKey = body.dedupeKey?.trim();
  const title = body.title?.trim();
  const message = body.body?.trim();
  const groupKey = (body.groupKey ?? "default").trim() || "default";
  const url = (body.url ?? "/").trim() || "/";

  if (!kind || !dedupeKey || !title || !message || body.fireAt == null) {
    return NextResponse.json(
      { error: "kind / dedupeKey / fireAt / title / body が必要です" },
      { status: 400 }
    );
  }

  const fireAtMs =
    typeof body.fireAt === "number"
      ? body.fireAt
      : Date.parse(String(body.fireAt));
  if (!Number.isFinite(fireAtMs) || fireAtMs <= Date.now() - 5_000) {
    return NextResponse.json(
      { error: "fireAt が無効です" },
      { status: 400 }
    );
  }

  const fireAt = new Date(fireAtMs).toISOString();

  const { error } = await supabase.from("scheduled_pushes").upsert(
    {
      user_id: user.id,
      kind,
      group_key: groupKey,
      dedupe_key: dedupeKey,
      fire_at: fireAt,
      title,
      body: message,
      url,
      status: "pending",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,dedupe_key" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, fireAt });
}
