import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { sendWebPush } from "@/lib/push/sendWebPush";
import { isVapidConfigured } from "@/lib/push/vapid";

type Body = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
};

const PROBE = {
  title: "AstroFocus",
  body: " ",
  url: "/home",
  tag: "astrofocus-sub-probe",
} as const;

/**
 * 端末の PushSubscription が生きているか確認する。
 * DB に無くてもクライアント keys で probe できる（死んだ購読の再 upsert を避ける）。
 * 410/404 なら DB 行があれば削除し gone を返す。
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  if (!isVapidConfigured()) {
    return NextResponse.json(
      { ok: false, gone: false, error: "VAPID not configured" },
      { status: 503 }
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const endpoint = body.endpoint?.trim();
  if (!endpoint) {
    return NextResponse.json({ error: "endpoint が必要です" }, { status: 400 });
  }

  const { data: sub, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", user.id)
    .eq("endpoint", endpoint)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const p256dh = (sub?.p256dh ?? body.keys?.p256dh)?.trim();
  const authKey = (sub?.auth ?? body.keys?.auth)?.trim();
  if (!p256dh || !authKey) {
    return NextResponse.json({ ok: false, gone: true, missing: true });
  }

  // ユーザー向け通知ではない。SW は tag を見て表示しない。
  const result = await sendWebPush(
    {
      endpoint,
      p256dh,
      auth: authKey,
    },
    PROBE,
    { urgency: "very-low", ttlSeconds: 60 }
  );

  if (result.ok) {
    return NextResponse.json({ ok: true, gone: false });
  }

  if (result.gone) {
    if (sub?.id) {
      await supabase.from("push_subscriptions").delete().eq("id", sub.id);
    }
    return NextResponse.json({
      ok: false,
      gone: true,
      statusCode: result.statusCode ?? null,
    });
  }

  return NextResponse.json({
    ok: false,
    gone: false,
    error: result.message,
    statusCode: result.statusCode ?? null,
  });
}
