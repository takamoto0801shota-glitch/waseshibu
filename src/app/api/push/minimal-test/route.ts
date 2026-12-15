import { after, NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { sendWebPush } from "@/lib/push/sendWebPush";
import { isVapidConfigured } from "@/lib/push/vapid";
import {
  createMinimalProbe,
  getMinimalProbe,
  setMinimalProbeSend,
} from "@/lib/push/minimalProbeStore";

const DELAY_MS = 10_000;
const LOG = "[push-minimal]";

/**
 * 最小構成テスト:
 * 購読確認 → レスポンス返却 → 10秒後に Web Push 送信
 * （ラダー／危機／schedule テーブルは使わない）
 */
export async function POST() {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  const vapidOk = isVapidConfigured();
  console.info(LOG, "POST start", { userId: user.id, vapidOk });

  if (!vapidOk) {
    console.warn(LOG, "VAPID not configured");
    return NextResponse.json(
      {
        ok: false,
        stageFailed: "vapid",
        error: "VAPID not configured",
        stages: {
          vapidOk: false,
          subscriptionInDb: false,
          pushSendQueued: false,
        },
      },
      { status: 503 }
    );
  }

  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, updated_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error(LOG, "DB select failed", error.message);
    return NextResponse.json(
      {
        ok: false,
        stageFailed: "subscriptionInDb",
        error: error.message,
        stages: {
          vapidOk: true,
          subscriptionInDb: false,
          pushSendQueued: false,
        },
      },
      { status: 500 }
    );
  }

  const subscriptionCount = subs?.length ?? 0;
  const subscriptionInDb = subscriptionCount > 0;
  console.info(LOG, "subscription lookup", {
    subscriptionCount,
    subscriptionInDb,
  });

  if (!subscriptionInDb || !subs) {
    return NextResponse.json(
      {
        ok: false,
        stageFailed: "subscriptionInDb",
        error: "No push_subscriptions row for this user",
        stages: {
          vapidOk: true,
          subscriptionInDb: false,
          pushSendQueued: false,
        },
      },
      { status: 400 }
    );
  }

  const probeId = crypto.randomUUID();
  const fireAt = Date.now() + DELAY_MS;
  createMinimalProbe({
    id: probeId,
    userId: user.id,
    createdAt: Date.now(),
    vapidOk: true,
    subscriptionCount,
    subscriptionInDb: true,
    fireAt,
  });

  const snapshot = subs.map((s) => ({
    id: s.id,
    endpoint: s.endpoint,
    p256dh: s.p256dh,
    auth: s.auth,
  }));

  after(async () => {
    const waitMs = Math.max(0, fireAt - Date.now());
    console.info(LOG, "waiting to send", { probeId, waitMs });
    await new Promise((r) => setTimeout(r, waitMs));

    let sent = 0;
    const errors: string[] = [];
    for (const sub of snapshot) {
      console.info(LOG, "sendWebPush attempt", {
        probeId,
        subId: sub.id,
        endpointTail: String(sub.endpoint).slice(-24),
      });
      const result = await sendWebPush(
        {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
        {
          title: "AstroFocus Minimal Test",
          body: "10秒後の最小テスト通知です。これが届けば Web Push 経路は生きています。",
          url: "/push-minimal",
          tag: "astrofocus-minimal-test",
        }
      );
      if (result.ok) {
        sent += 1;
        console.info(LOG, "sendWebPush ok", { probeId, subId: sub.id });
      } else {
        errors.push(result.message);
        console.warn(LOG, "sendWebPush failed", {
          probeId,
          subId: sub.id,
          gone: result.gone,
          statusCode: result.statusCode,
          message: result.message,
        });
      }
    }

    const sendOk = sent > 0;
    setMinimalProbeSend(probeId, user.id, {
      ok: sendOk,
      at: Date.now(),
      sent,
      error: sendOk ? undefined : errors[0] ?? "send failed",
      errors,
    });
    console.info(LOG, "send phase done", { probeId, sent, sendOk, errors });
  });

  console.info(LOG, "queued send in 10s", { probeId, fireAt });
  return NextResponse.json({
    ok: true,
    probeId,
    fireAt,
    delayMs: DELAY_MS,
    stages: {
      vapidOk: true,
      subscriptionInDb: true,
      pushSendQueued: true,
    },
    subscriptionCount,
  });
}

/** 送信結果ポーリング用 */
export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { user } = auth;

  const url = new URL(request.url);
  const probeId = url.searchParams.get("probeId")?.trim();
  if (!probeId) {
    return NextResponse.json({ error: "probeId required" }, { status: 400 });
  }

  const row = getMinimalProbe(probeId, user.id);
  if (!row) {
    return NextResponse.json({ error: "probe not found" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    probeId: row.id,
    fireAt: row.fireAt,
    subscriptionInDb: row.subscriptionInDb,
    subscriptionCount: row.subscriptionCount,
    vapidOk: row.vapidOk,
    send: row.send,
  });
}
