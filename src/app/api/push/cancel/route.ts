import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { createServiceClient } from "@/lib/supabase/service";
import { isFencedPushGroup } from "@/lib/push/fence/constants";
import {
  applyPushGroupFenceOp,
  fenceHttpStatus,
} from "@/lib/push/fence/applyFenceRpc";
import { parseFenceBodyFields } from "@/lib/push/fence/parseFenceBody";
import { EMPTY_DESIRED_HASH } from "@/lib/push/fence/desiredHash";

/** グループ単位で pending をキャンセル。purge 時は行を物理削除して無かったことにする */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth) return unauthorized();
  const { supabase, user } = auth;

  let groupKey = "default";
  let reason = "unspecified";
  let kinds: string[] | null = null;
  let dedupeKeys: string[] | null = null;
  let purge = false;
  let rawBody: Record<string, unknown> = {};
  try {
    const body = (await request.json()) as {
      groupKey?: string;
      reason?: string;
      kinds?: string[];
      dedupeKeys?: string[];
      /** true: pending/cancelled 行を DELETE（積み上げない） */
      purge?: boolean;
      fence?: Record<string, unknown>;
      operationType?: string;
      opId?: string;
      intentId?: string;
      expectedRevision?: string;
      observedContentSeq?: string;
      observedDesiredHash?: string;
    };
    rawBody = body as Record<string, unknown>;
    if (body.groupKey?.trim()) groupKey = body.groupKey.trim();
    if (body.reason?.trim()) reason = body.reason.trim().slice(0, 120);
    if (Array.isArray(body.kinds) && body.kinds.length > 0) {
      kinds = body.kinds
        .map((k) => String(k).trim())
        .filter(Boolean)
        .slice(0, 40);
    }
    if (Array.isArray(body.dedupeKeys) && body.dedupeKeys.length > 0) {
      dedupeKeys = body.dedupeKeys
        .map((k) => String(k).trim())
        .filter(Boolean)
        .slice(0, 80);
    }
    purge = body.purge === true;
  } catch {
    /* default */
  }

  const cancelledAt = new Date().toISOString();

  // --- Phase 1: fenced 単一 group ---
  if (isFencedPushGroup(groupKey)) {
    const parsed = parseFenceBodyFields({
      ...rawBody,
      operationType: rawBody.operationType ?? "clear",
    });
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: "fence_required" },
        { status: 400 }
      );
    }
    const { fence } = parsed;
    const opType =
      fence.operationType === "cancel_all_group"
        ? "cancel_all_group"
        : "clear";
    const result = await applyPushGroupFenceOp(supabase, {
      groupKey,
      opId: fence.opId,
      intentId: fence.intentId,
      operationType: opType,
      expectedRevision: fence.expectedRevision,
      observedContentSeq: fence.observedContentSeq,
      observedDesiredHash: fence.observedDesiredHash,
      purge,
      dedupeKeys,
      kinds,
    });
    const status = fenceHttpStatus(result);
    return NextResponse.json(
      {
        ok: result.ok === true,
        purged: purge,
        updatedCount: result.updated_count ?? 0,
        groupKey,
        reason,
        cancelledAt,
        revision: result.revision != null ? String(result.revision) : undefined,
        contentSeq:
          result.content_seq != null ? String(result.content_seq) : undefined,
        content_seq:
          result.content_seq != null ? String(result.content_seq) : undefined,
        desiredHash: result.desired_hash,
        desired_hash: result.desired_hash,
        cancelEpoch:
          result.cancel_epoch != null
            ? String(result.cancel_epoch)
            : undefined,
        code: result.code,
        idempotent: result.idempotent,
      },
      { status }
    );
  }

  // --- cancel_all "*" : fenced group を同一 RPC TX で処理してから他 group を従来どおり ---
  if (groupKey === "*") {
    const parsed = parseFenceBodyFields({
      ...rawBody,
      operationType: "cancel_all_group",
      // fence 未送信時は fail-closed ではなく、サーバ側で「観測 0」を要求できないため
      // クライアントが fence を付ける。未添付なら危機 group だけは拒否せず
      // expectedRevision 等を body から読む。無ければ 400。
    });
    if (!parsed.ok) {
      return NextResponse.json(
        {
          error:
            "cancel * には v4-crisis-extend 用 fence（opId/intent/revision/observed）が必要です",
          code: "fence_required",
          detail: parsed.error,
        },
        { status: 400 }
      );
    }
    const { fence } = parsed;
    const fenced = await applyPushGroupFenceOp(supabase, {
      groupKey: "v4-crisis-extend",
      opId: fence.opId,
      intentId: fence.intentId,
      operationType: "cancel_all_group",
      expectedRevision: fence.expectedRevision,
      observedContentSeq: fence.observedContentSeq,
      observedDesiredHash: fence.observedDesiredHash,
      purge,
      dedupeKeys: null,
      kinds: null,
    });
    if (!fenced.ok) {
      const status = fenceHttpStatus(fenced);
      return NextResponse.json(
        {
          ok: false,
          groupKey: "*",
          reason,
          cancelledAt,
          code: fenced.code,
          revision:
            fenced.revision != null ? String(fenced.revision) : undefined,
          content_seq:
            fenced.content_seq != null
              ? String(fenced.content_seq)
              : undefined,
          desired_hash: fenced.desired_hash ?? EMPTY_DESIRED_HASH,
        },
        { status }
      );
    }
    // 他 group + 残余: 従来の一括 cancel（危機分は既に cancelled）
    // 全 group 原子性は Phase1 保証外
  }

  // purge: 認証済みユーザーの行を DELETE（service role 優先。無ければ user client）
  // sent は届いた履歴として残す。pending/cancelled だけ無かったことにする。
  if (purge) {
    const db = createServiceClient() ?? supabase;
    let del = db
      .from("scheduled_pushes")
      .delete()
      .eq("user_id", user.id)
      .in("status", ["pending", "cancelled"]);

    if (groupKey !== "*") {
      del = del.eq("group_key", groupKey);
    }
    // fenced group の単独 purge は上で return 済み。* のとき危機以外も消す
    if (kinds != null) {
      del = del.in("kind", kinds);
    }
    if (dedupeKeys != null) {
      del = del.in("dedupe_key", dedupeKeys);
    }

    const { data, error } = await del.select("id");
    if (error) {
      console.warn("[push/cancel] purge failed", {
        groupKey,
        reason,
        error: error.message,
      });
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const updatedCount = data?.length ?? 0;
    console.info("[push/cancel] purged", {
      groupKey,
      reason,
      updatedCount,
      dedupeKeyCount: dedupeKeys?.length ?? null,
    });
    return NextResponse.json({
      ok: true,
      purged: true,
      updatedCount,
      groupKey,
      reason,
      cancelledAt,
    });
  }

  // updated_at フェンスは付けない。
  // in-flight schedule が cancel 直後に upsert しても、クライアント側で
  // 「cancel 後に書いた行」を捨てる／sweep する。ここでは pending を確実に落とす。
  // ※ v4-crisis-extend 単独は上で fence RPC 済み。* は危機を RPC 後にここでも更新（冪等）。
  let query = supabase
    .from("scheduled_pushes")
    .update({
      status: "cancelled",
      updated_at: cancelledAt,
    })
    .eq("user_id", user.id)
    .eq("status", "pending");

  // "*" = 全グループ（サインアウト時など）
  if (groupKey !== "*") {
    query = query.eq("group_key", groupKey);
  }
  if (kinds != null) {
    query = query.in("kind", kinds);
  }
  if (dedupeKeys != null) {
    query = query.in("dedupe_key", dedupeKeys);
  }

  const { data, error } = await query.select("id");

  if (error) {
    console.warn("[push/cancel] failed", {
      groupKey,
      reason,
      error: error.message,
    });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const updatedCount = data?.length ?? 0;
  console.info("[push/cancel]", {
    groupKey,
    reason,
    updatedCount,
    dedupeKeyCount: dedupeKeys?.length ?? null,
  });

  return NextResponse.json({
    ok: true,
    updatedCount,
    groupKey,
    reason,
    cancelledAt,
  });
}
