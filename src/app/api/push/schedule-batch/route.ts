import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import { SCHEDULE_SAME_FIRE_TOLERANCE_MS } from "@/lib/notifications/leadWarningTiming";
import { isFencedPushGroup } from "@/lib/push/fence/constants";
import {
  applyPushGroupFenceOp,
  fenceHttpStatus,
} from "@/lib/push/fence/applyFenceRpc";
import { parseFenceBodyFields } from "@/lib/push/fence/parseFenceBody";

type ScheduleItem = {
  kind?: string;
  groupKey?: string;
  dedupeKey?: string;
  fireAt?: string | number;
  title?: string;
  body?: string;
  url?: string;
};

type Body = {
  items?: ScheduleItem[];
  fence?: Record<string, unknown>;
  operationType?: string;
  opId?: string;
  intentId?: string;
  expectedRevision?: string;
  observedContentSeq?: string;
  observedDesiredHash?: string;
  nextDesired?: { fireAtMs?: number; returnUrl?: string };
};

type ItemResult = {
  dedupeKey: string;
  ok: boolean;
  skipped?: string;
  error?: string;
  fireAt?: string;
  groupKey?: string;
};

/**
 * ラダー段を1リクエストでまとめて予約。
 * 端末が途中でサスペンドしても、サーバー側で全段を一気に書ける。
 *
 * 原則: backup は本命と同じ title/body に強制統一（危機のランダムずれ防止）。
 * 例外: 5分枠 backup は別 title・body を許可。
 */
const BACKUP_ALLOW_DIFFERENT_BODY = new Set([
  "break_five_minutes_backup",
  "study_pickup_5min_backup",
]);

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

  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    return NextResponse.json({ error: "items が必要です" }, { status: 400 });
  }
  if (items.length > 40) {
    return NextResponse.json({ error: "items が多すぎます" }, { status: 400 });
  }

  const groupKeys = new Set(
    items.map((i) => (i.groupKey ?? "default").trim() || "default")
  );
  if (groupKeys.size !== 1) {
    return NextResponse.json(
      {
        error: "schedule-batch は1リクエストにつき1 group_keyのみ許可",
        code: "mixed_group_keys",
        groupKeys: [...groupKeys],
      },
      { status: 400 }
    );
  }
  const batchGroupKey = [...groupKeys][0]!;

  // --- Phase 1: fenced group は旧 upsert 禁止・単一 TX RPC ---
  if (isFencedPushGroup(batchGroupKey)) {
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
        { error: "schedule-batch には set/extend/replace が必要です" },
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

    const now = Date.now();
    const normalized: Array<{
      kind: string;
      groupKey: string;
      dedupeKey: string;
      fireAt: number;
      title: string;
      body: string;
      url: string;
    }> = [];
    const earlyResults: ItemResult[] = [];

    for (const raw of items) {
      const kind = raw.kind?.trim();
      const dedupeKey = raw.dedupeKey?.trim();
      let title = raw.title?.trim();
      let message = raw.body?.trim();
      const url = (raw.url ?? "/").trim() || "/";
      if (!kind || !dedupeKey || !title || !message || raw.fireAt == null) {
        earlyResults.push({
          dedupeKey: dedupeKey || "(missing)",
          ok: false,
          error: "invalid",
          groupKey: batchGroupKey,
        });
        continue;
      }
      const fireAtMs =
        typeof raw.fireAt === "number"
          ? raw.fireAt
          : Date.parse(String(raw.fireAt));
      if (!Number.isFinite(fireAtMs) || fireAtMs <= now - 90_000) {
        earlyResults.push({
          dedupeKey,
          ok: false,
          error: "fireAt",
          groupKey: batchGroupKey,
        });
        continue;
      }
      // backup 本文統一（既存契約）
      if (kind.endsWith("_backup") && !BACKUP_ALLOW_DIFFERENT_BODY.has(kind)) {
        const primaryKind = kind.slice(0, -"_backup".length);
        const primary = normalized.find((n) => n.kind === primaryKind);
        if (primary) {
          title = primary.title;
          message = primary.body;
        }
      }
      normalized.push({
        kind,
        groupKey: batchGroupKey,
        dedupeKey,
        fireAt: fireAtMs,
        title,
        body: message,
        url,
      });
    }

    if (normalized.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          okCount: 0,
          total: items.length,
          results: earlyResults,
          error: "no valid items",
        },
        { status: 400 }
      );
    }

    const result = await applyPushGroupFenceOp(supabase, {
      groupKey: batchGroupKey,
      opId: fence.opId,
      intentId: fence.intentId,
      operationType: fence.operationType,
      expectedRevision: fence.expectedRevision,
      observedContentSeq: fence.observedContentSeq,
      observedDesiredHash: fence.observedDesiredHash,
      nextDesired,
      items: normalized,
    });

    const status = fenceHttpStatus(result);
    const itemResults: ItemResult[] = [
      ...earlyResults,
      ...normalized.map((n) => ({
        dedupeKey: n.dedupeKey,
        ok: result.ok === true,
        error: result.ok ? undefined : result.code,
        fireAt: new Date(n.fireAt).toISOString(),
        groupKey: batchGroupKey,
      })),
    ];
    const okCount = itemResults.filter((r) => r.ok).length;
    return NextResponse.json(
      {
        ok: result.ok === true && okCount === itemResults.length,
        okCount,
        total: itemResults.length,
        results: itemResults,
        revision: result.revision != null ? String(result.revision) : undefined,
        contentSeq:
          result.content_seq != null ? String(result.content_seq) : undefined,
        content_seq:
          result.content_seq != null ? String(result.content_seq) : undefined,
        desiredHash: result.desired_hash,
        desired_hash: result.desired_hash,
        desiredFireAtMs: result.desired_fire_at_ms,
        desired_fire_at_ms: result.desired_fire_at_ms,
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

  const now = Date.now();
  const results: ItemResult[] = [];
  /** 同一バッチ内で本命の文言を覚え、backup に強制コピー */
  const primaryMessageByKind = new Map<
    string,
    { title: string; body: string }
  >();

  for (const raw of items) {
    const kind = raw.kind?.trim();
    const dedupeKey = raw.dedupeKey?.trim();
    let title = raw.title?.trim();
    let message = raw.body?.trim();
    const groupKey = (raw.groupKey ?? "default").trim() || "default";
    const url = (raw.url ?? "/").trim() || "/";

    if (!kind || !dedupeKey || !title || !message || raw.fireAt == null) {
      results.push({
        dedupeKey: dedupeKey || "(missing)",
        ok: false,
        error: "invalid",
        groupKey,
      });
      continue;
    }

    const fireAtMs =
      typeof raw.fireAt === "number"
        ? raw.fireAt
        : Date.parse(String(raw.fireAt));
    if (!Number.isFinite(fireAtMs) || fireAtMs <= now - 90_000) {
      results.push({
        dedupeKey,
        ok: false,
        error: "fireAt",
        fireAt: Number.isFinite(fireAtMs)
          ? new Date(fireAtMs).toISOString()
          : String(raw.fireAt),
        groupKey,
      });
      continue;
    }

    const fireAt = new Date(fireAtMs).toISOString();

    // backup は本命と同じ title/body に強制統一（ランダム再抽選のずれ防止）
    // 5分枠 backup だけ別本文を通す
    if (kind.endsWith("_backup") && !BACKUP_ALLOW_DIFFERENT_BODY.has(kind)) {
      const primaryKind = kind.slice(0, -"_backup".length);
      const fromBatch = primaryMessageByKind.get(`${groupKey}:${primaryKind}`);
      if (fromBatch) {
        title = fromBatch.title;
        message = fromBatch.body;
      } else {
        const { data: primaries } = await supabase
          .from("scheduled_pushes")
          .select("title, body, fire_at")
          .eq("user_id", user.id)
          .eq("group_key", groupKey)
          .eq("kind", primaryKind)
          .in("status", ["pending", "sent"])
          .order("updated_at", { ascending: false })
          .limit(8);
        if (primaries && primaries.length > 0) {
          // backup 相対オフセットは step(+7s) / 配信窓猶予(+25s/+30s) があり得るので、
          // backup 直前の本命（fire_at <= backup）で最も近い行を選ぶ
          let best = primaries[0]!;
          let bestDist = Number.POSITIVE_INFINITY;
          for (const row of primaries) {
            const t = Date.parse(String(row.fire_at));
            if (!Number.isFinite(t)) continue;
            if (t > fireAtMs + 1_000) continue;
            const dist = Math.abs(fireAtMs - t);
            if (dist < bestDist) {
              bestDist = dist;
              best = row;
            }
          }
          if (best.title && best.body) {
            title = String(best.title);
            message = String(best.body);
          }
        }
      }
    } else if (!kind.endsWith("_backup")) {
      primaryMessageByKind.set(`${groupKey}:${kind}`, { title, body: message });
    } else {
      // 別本文許可の backup: 本命マップには載せない（後続 soft_backup 等が拾わない）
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

      // 一度 sent になった行は二度と pending に戻さない（本命+backup の2通上限を守る）
      // ただし fire_at が別イベントなら「予約できた」と嘘をつかない（固定 dedupe 閉塞の検知）
      if (existing.status === "sent") {
        if (!kind.endsWith("_backup") && existing.title && existing.body) {
          primaryMessageByKind.set(`${groupKey}:${kind}`, {
            title: String(existing.title),
            body: String(existing.body),
          });
        }
        if (sameFire) {
          results.push({
            dedupeKey,
            ok: true,
            skipped: "already-sent",
            fireAt,
            groupKey,
          });
        } else {
          results.push({
            dedupeKey,
            ok: false,
            skipped: "already-sent-other-fire",
            error: "dedupe-collision",
            fireAt,
            groupKey,
          });
        }
        continue;
      }

      // cancelled → pending の再予約は許可する。
      // 以前の already-cancelled スキップは cancel 直後の張り直しを
      // 「成功」扱いで潰し、ラダー／危機／延長の欠報を量産していた。

      if (
        existing.status === "pending" &&
        sameFire &&
        existing.title === title &&
        existing.body === message &&
        existing.url === url &&
        existing.kind === kind
      ) {
        if (!kind.endsWith("_backup")) {
          primaryMessageByKind.set(`${groupKey}:${kind}`, {
            title,
            body: message,
          });
        }
        results.push({
          dedupeKey,
          ok: true,
          skipped: "unchanged",
          fireAt,
          groupKey,
        });
        continue;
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
      results.push({
        dedupeKey,
        ok: false,
        error: error.message,
        fireAt,
        groupKey,
      });
      continue;
    }
    if (!kind.endsWith("_backup")) {
      primaryMessageByKind.set(`${groupKey}:${kind}`, { title, body: message });
    }
    results.push({ dedupeKey, ok: true, fireAt, groupKey });
  }

  const okCount = results.filter((r) => r.ok).length;
  const skipReasons = results
    .filter((r) => r.skipped)
    .map((r) => ({
      dedupeKey: r.dedupeKey,
      skipped: r.skipped,
      fireAt: r.fireAt,
      groupKey: r.groupKey,
    }));
  const skipCount = skipReasons.length;
  const failReasons = results
    .filter((r) => !r.ok)
    .map((r) => ({
      dedupeKey: r.dedupeKey,
      error: r.error,
      fireAt: r.fireAt,
      groupKey: r.groupKey,
    }));

  console.info("[push/schedule-batch]", {
    total: results.length,
    okCount,
    skipCount,
    skipReasons,
    failCount: failReasons.length,
    failReasons,
    items: results.map((r) => ({
      dedupeKey: r.dedupeKey,
      ok: r.ok,
      skipped: r.skipped,
      error: r.error,
      fireAt: r.fireAt,
      groupKey: r.groupKey,
    })),
  });

  return NextResponse.json({
    ok: okCount === results.length,
    okCount,
    total: results.length,
    skipCount,
    results,
  });
}
