import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { SCHEDULE_SAME_FIRE_TOLERANCE_MS } from "@/lib/notifications/leadWarningTiming";
import { isFencedPushGroup } from "@/lib/push/fence/constants";
import {
  applyPushGroupFenceOp,
  fenceHttpStatus,
} from "@/lib/push/fence/applyFenceRpc";
import { parseFenceBodyFields } from "@/lib/push/fence/parseFenceBody";

type ScheduleBody = {
  kind?: string;
  groupKey?: string;
  dedupeKey?: string;
  fireAt?: string | number;
  title?: string;
  body?: string;
  url?: string;
  fence?: Record<string, unknown>;
  operationType?: string;
  opId?: string;
  intentId?: string;
  expectedRevision?: string;
  observedContentSeq?: string;
  observedDesiredHash?: string;
  nextDesired?: { fireAtMs?: number; returnUrl?: string };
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
  // クライアント late-join（30s）＋時計ずれ余裕
  if (!Number.isFinite(fireAtMs) || fireAtMs <= Date.now() - 90_000) {
    return NextResponse.json(
      { error: "fireAt が無効です" },
      { status: 400 }
    );
  }

  const fireAt = new Date(fireAtMs).toISOString();

  // --- Phase 1: fenced group は旧 upsert 禁止 ---
  if (isFencedPushGroup(groupKey)) {
    const parsed = parseFenceBodyFields(body as Record<string, unknown>);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: "fence_required" },
        { status: 400 }
      );
    }
    const { fence } = parsed;
    if (
      fence.operationType !== "set" &&
      fence.operationType !== "extend" &&
      fence.operationType !== "replace"
    ) {
      return NextResponse.json(
        { error: "schedule には set/extend/replace が必要です" },
        { status: 400 }
      );
    }
    const nextDesired =
      fence.nextDesired ??
      (body.nextDesired?.fireAtMs != null && body.nextDesired.returnUrl
        ? {
            fireAtMs: body.nextDesired.fireAtMs,
            returnUrl: body.nextDesired.returnUrl,
          }
        : null);
    if (!nextDesired) {
      return NextResponse.json(
        { error: "nextDesired が必要です" },
        { status: 400 }
      );
    }

    const result = await applyPushGroupFenceOp(supabase, {
      groupKey,
      opId: fence.opId,
      intentId: fence.intentId,
      operationType: fence.operationType,
      expectedRevision: fence.expectedRevision,
      observedContentSeq: fence.observedContentSeq,
      observedDesiredHash: fence.observedDesiredHash,
      nextDesired,
      items: [
        {
          kind,
          groupKey,
          dedupeKey,
          fireAt: fireAtMs,
          title,
          body: message,
          url,
        },
      ],
    });

    const status = fenceHttpStatus(result);
    return NextResponse.json(
      {
        ...result,
        fireAt,
        // 十進文字列を維持（Number 化しない）
        revision: result.revision != null ? String(result.revision) : undefined,
        contentSeq:
          result.content_seq != null ? String(result.content_seq) : undefined,
        content_seq:
          result.content_seq != null ? String(result.content_seq) : undefined,
        cancelEpoch:
          result.cancel_epoch != null
            ? String(result.cancel_epoch)
            : undefined,
      },
      { status }
    );
  }

  const { data: existing } = await supabase
    .from("scheduled_pushes")
    .select("status, fire_at, title, body, url, kind")
    .eq("user_id", user.id)
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();

  if (existing) {
    const existingFireMs = Date.parse(String(existing.fire_at));
    // M12: min-gap と同じ許容（旧 5s だと +7s 滑りで updated_at だけ動く）
    const sameFire =
      Number.isFinite(existingFireMs) &&
      Math.abs(existingFireMs - fireAtMs) < SCHEDULE_SAME_FIRE_TOLERANCE_MS;

    // 送信済みは late-join で fire_at がずれても復活させない
    // 別イベント（fire_at が大きく違う）なら成功扱いしない
    if (existing.status === "sent") {
      if (sameFire) {
        return NextResponse.json({
          ok: true,
          fireAt,
          skipped: "already-sent",
        });
      }
      return NextResponse.json(
        {
          ok: false,
          fireAt,
          skipped: "already-sent-other-fire",
          error: "dedupe-collision",
        },
        { status: 409 }
      );
    }

    // cancelled → pending の再予約は許可する（非 fenced group）。
    // pending で内容・時刻が同じなら updated_at を触らない
    if (
      existing.status === "pending" &&
      sameFire &&
      existing.title === title &&
      existing.body === message &&
      existing.url === url &&
      existing.kind === kind
    ) {
      return NextResponse.json({
        ok: true,
        fireAt,
        skipped: "unchanged",
      });
    }
  }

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
