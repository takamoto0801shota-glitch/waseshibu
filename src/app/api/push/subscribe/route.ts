import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { createServiceClient } from "@/lib/supabase/service";
import { selectStaleSameDeviceSubscriptionIds } from "@/lib/push/sameDeviceSubscriptions";

type Body = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
  userAgent?: string;
};

/** PushSubscription を upsert（同一 endpoint は更新） */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const endpoint = body.endpoint?.trim();
  const p256dh = body.keys?.p256dh?.trim();
  const authKey = body.keys?.auth?.trim();
  const userAgent = body.userAgent?.slice(0, 500) ?? null;
  if (!endpoint || !p256dh || !authKey) {
    return NextResponse.json(
      { error: "endpoint / keys.p256dh / keys.auth が必要です" },
      { status: 400 }
    );
  }

  // 別ユーザーが同じ endpoint を持っていると RLS で upsert が失敗し購読不能になる
  const service = createServiceClient();
  if (service) {
    await service
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint)
      .neq("user_id", user.id);
  }

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint,
      p256dh,
      auth: authKey,
      user_agent: userAgent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // 同じ端末系統の古い endpoint は残さない。今 upsert した行と、別端末（iPhone と Mac など）は残す。
  const { data: ownRows, error: listError } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, user_agent")
    .eq("user_id", user.id);
  if (listError) {
    console.warn("[push/subscribe] list own subscriptions failed", listError.message);
  } else {
    const staleIds = selectStaleSameDeviceSubscriptionIds({
      rows: ownRows ?? [],
      currentEndpoint: endpoint,
      currentUserAgent: userAgent,
    });
    if (staleIds.length > 0) {
      const { error: pruneError } = await supabase
        .from("push_subscriptions")
        .delete()
        .eq("user_id", user.id)
        .in("id", staleIds)
        .neq("endpoint", endpoint);
      if (pruneError) {
        console.warn("[push/subscribe] prune stale subscriptions failed", pruneError.message);
      }
    }
  }

  return NextResponse.json({ ok: true });
}

/** 自分の subscription を削除 */
export async function DELETE(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  let endpoint: string | undefined;
  try {
    const body = (await request.json()) as { endpoint?: string };
    endpoint = body.endpoint?.trim();
  } catch {
    /* optional body */
  }

  let query = supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id);
  if (endpoint) {
    query = query.eq("endpoint", endpoint);
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
