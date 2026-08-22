import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { sendWebPush } from "@/lib/push/sendWebPush";
import { isVapidConfigured } from "@/lib/push/vapid";

function authorizeCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  if (header === `Bearer ${secret}`) return true;
  const url = new URL(request.url);
  return url.searchParams.get("secret") === secret;
}

/**
 * 期限到来した scheduled_pushes を Web Push 送信。
 * Railway Cron 等から 1 分ごとに呼ぶ。
 */
export async function POST(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isVapidConfigured()) {
    return NextResponse.json(
      { error: "VAPID not configured" },
      { status: 503 }
    );
  }

  const supabase = createServiceClient();
  if (!supabase) {
    // Cron 認証は成功。SERVICE_ROLE 未設定時も /login リダイレクトせず 200 を返す
    // （実送信には SUPABASE_SERVICE_ROLE_KEY が必要）
    return NextResponse.json({
      ok: true,
      due: 0,
      sent: 0,
      failed: 0,
      removedSubs: 0,
      warning: "SUPABASE_SERVICE_ROLE_KEY is required for dispatch",
    });
  }

  const nowIso = new Date().toISOString();
  const { data: due, error } = await supabase
    .from("scheduled_pushes")
    .select("id, user_id, title, body, url, kind")
    .eq("status", "pending")
    .lte("fire_at", nowIso)
    .order("fire_at", { ascending: true })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let sent = 0;
  let failed = 0;
  let removedSubs = 0;

  for (const job of due ?? []) {
    const { data: subs } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", job.user_id);

    if (!subs || subs.length === 0) {
      await supabase
        .from("scheduled_pushes")
        .update({
          status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id);
      failed += 1;
      continue;
    }

    let anyOk = false;
    for (const sub of subs) {
      const result = await sendWebPush(
        {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
        {
          title: job.title,
          body: job.body,
          url: job.url,
          tag: `astrofocus-${job.kind}`,
        }
      );
      if (result.ok) {
        anyOk = true;
        sent += 1;
      } else if (result.gone) {
        await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        removedSubs += 1;
      }
    }

    await supabase
      .from("scheduled_pushes")
      .update({
        status: anyOk ? "sent" : "failed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    if (!anyOk) failed += 1;
  }

  return NextResponse.json({
    ok: true,
    due: due?.length ?? 0,
    sent,
    failed,
    removedSubs,
  });
}

export async function GET(request: Request) {
  return POST(request);
}
