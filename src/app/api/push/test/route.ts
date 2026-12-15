import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { sendWebPush } from "@/lib/push/sendWebPush";
import { isVapidConfigured } from "@/lib/push/vapid";

/** 自分の端末へテスト Push（即時） */
export async function POST() {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  if (!isVapidConfigured()) {
    return NextResponse.json(
      { error: "VAPID not configured" },
      { status: 503 }
    );
  }

  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!subs || subs.length === 0) {
    return NextResponse.json(
      { error: "Push subscription がありません。先に通知を有効にしてください。" },
      { status: 400 }
    );
  }

  let sent = 0;
  let removed = 0;
  const errors: string[] = [];

  for (const sub of subs) {
    const result = await sendWebPush(
      {
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
      },
      {
        title: "ASTROFOCUS Test Notification 🚀",
        body: "Web Push のテストです。アプリを閉じていても届いていれば成功です。",
        url: "/home",
        tag: "astrofocus-test",
      }
    );
    if (result.ok) {
      sent += 1;
    } else if (result.gone) {
      await supabase.from("push_subscriptions").delete().eq("id", sub.id);
      removed += 1;
    } else {
      errors.push(result.message);
    }
  }

  return NextResponse.json({
    ok: sent > 0,
    sent,
    removed,
    errors,
  });
}
