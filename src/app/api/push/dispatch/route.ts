import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { sendWebPush } from "@/lib/push/sendWebPush";
import {
  DISPATCH_MISS_RECOVERY_GAP_MS,
  resolveDispatchWakePlan,
  resolveMissRecoveryAttempts,
  resolvePushMinGapPlan,
} from "@/lib/push/dispatchSendPolicy";
import {
  DISPATCH_CLAIM_LEASE_MS,
  DISPATCH_MAX_SEND_ATTEMPTS,
  acceptClaimRpcRow,
  resolveClaimedJobCompletion,
} from "@/lib/push/dispatchClaimPolicy";
import { isVapidConfigured } from "@/lib/push/vapid";
import { authorizeCronRequest } from "@/lib/push/dispatchAuth";
import {
  classifyDispatchDbError,
  httpStatusForDispatchFailure,
  recoveryHintForDispatchFailure,
} from "@/lib/push/dispatchErrors";
import {
  markPushDispatchFailure,
  markPushDispatchSuccess,
} from "@/lib/push/dispatchHeartbeat";
import { NOTIFICATION_MIN_GAP_MS } from "@/lib/notifications/leadWarningTiming";
import { randomUUID } from "node:crypto";

function pushSourceFromRequest(
  request: Request
): "poller" | "cron" | "unknown" {
  const raw = request.headers.get("x-push-source") ?? "";
  if (raw === "poller") return "poller";
  if (raw === "cron-followup") return "cron";
  return "cron";
}

type ClaimedPushRow = {
  id: string;
  status: string;
  attempt_count?: number | null;
  claim_token?: string | null;
};

async function rpcClaimScheduledPush(
  supabase: SupabaseClient,
  id: string,
  token: string,
  leaseMs: number
): Promise<ClaimedPushRow | null> {
  const { data, error } = await supabase.rpc("claim_scheduled_push", {
    p_id: id,
    p_token: token,
    p_lease_ms: leaseMs,
  });
  if (error) {
    console.warn("[push/dispatch] claim rpc failed", {
      id,
      error: error.message,
    });
    return null;
  }
  if (!data) return null;
  const row = (Array.isArray(data) ? data[0] : data) as ClaimedPushRow | null;
  if (!row) return null;
  // 全NULL object / 他 worker の token / 非 sending は失敗（begin・Push に進まない）
  if (!acceptClaimRpcRow(row, token)) return null;
  return row;
}

async function rpcBeginAttempt(
  supabase: SupabaseClient,
  id: string,
  token: string
): Promise<ClaimedPushRow | null> {
  const { data, error } = await supabase.rpc("begin_scheduled_push_attempt", {
    p_id: id,
    p_token: token,
    p_max_attempts: DISPATCH_MAX_SEND_ATTEMPTS,
  });
  if (error) {
    console.warn("[push/dispatch] begin_attempt rpc failed", {
      id,
      error: error.message,
    });
    return null;
  }
  if (!data) return null;
  const row = (Array.isArray(data) ? data[0] : data) as ClaimedPushRow | null;
  return row ?? null;
}

async function rpcCompleteSent(
  supabase: SupabaseClient,
  id: string,
  token: string
): Promise<boolean> {
  for (let i = 0; i < 5; i += 1) {
    const { data, error } = await supabase.rpc("complete_scheduled_push_sent", {
      p_id: id,
      p_token: token,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (!error && row) return true;
    if (error) {
      console.warn("[push/dispatch] complete_sent rpc failed", {
        id,
        attempt: i + 1,
        error: error.message,
      });
    } else {
      // token 不一致等 — 新しい worker が所有。成功後 failed にはしない
      console.warn("[push/dispatch] complete_sent no row (token/status race)", {
        id,
        attempt: i + 1,
      });
      return false;
    }
    await new Promise((r) => setTimeout(r, 50 * (i + 1)));
  }
  return false;
}

async function rpcReleaseRetry(
  supabase: SupabaseClient,
  id: string,
  token: string,
  err?: string
): Promise<boolean> {
  const { data } = await supabase.rpc("release_scheduled_push_for_retry", {
    p_id: id,
    p_token: token,
    p_error: err ?? null,
  });
  const row = Array.isArray(data) ? data[0] : data;
  return Boolean(row);
}

async function rpcCompleteFailed(
  supabase: SupabaseClient,
  id: string,
  token: string,
  err?: string
): Promise<boolean> {
  const { data } = await supabase.rpc("complete_scheduled_push_failed", {
    p_id: id,
    p_token: token,
    p_error: err ?? null,
  });
  const row = Array.isArray(data) ? data[0] : data;
  return Boolean(row);
}

async function rpcCompleteExhausted(
  supabase: SupabaseClient,
  id: string,
  token: string,
  err?: string
): Promise<boolean> {
  const { data } = await supabase.rpc("complete_scheduled_push_exhausted", {
    p_id: id,
    p_token: token,
    p_error: err ?? null,
  });
  const row = Array.isArray(data) ? data[0] : data;
  return Boolean(row);
}

/** H10: poller 不在時、cron が近接 due を取りこぼさないための同一プロセス follow-up */
let cronFollowupTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleCronFollowupDispatch(
  requestUrl: string,
  authorization: string | null,
  nextDueAtMs: number
): void {
  const until = nextDueAtMs - Date.now();
  if (!Number.isFinite(until) || until > 50_000) return;
  const delay = Math.max(100, Math.min(50_000, until));
  if (cronFollowupTimer) clearTimeout(cronFollowupTimer);
  cronFollowupTimer = setTimeout(() => {
    cronFollowupTimer = null;
    const secret = process.env.CRON_SECRET ?? "";
    void fetch(requestUrl, {
      method: "POST",
      headers: {
        Authorization: authorization ?? (secret ? `Bearer ${secret}` : ""),
        "Content-Type": "application/json",
        "X-Push-Source": "cron-followup",
      },
      signal: AbortSignal.timeout(20_000),
    }).catch((error) => {
      console.warn("[push/dispatch] cron-followup failed", error);
    });
  }, delay);
}

/** 廃止 kind。due 取得からも除外し、pending なら cancelled にする */
const OBSOLETE_DISPATCH_KINDS = [
  "crisis_no_return_late",
  "study_pickup_crisis_4",
  // 旧 1分半枠（本命 / soft）— 予約しない
  "break_one_minute",
  "break_one_minute_backup",
  "break_one_minute_soft",
  "break_one_minute_soft_backup",
  "study_pickup_1min",
  "study_pickup_1min_backup",
  "study_pickup_1min_soft",
  "study_pickup_1min_soft_backup",
  // 旧 T+14s 延長推奨（本命 / backup）— 予約しない
  "extend_recommend",
  "extend_recommend_backup",
  "study_pickup_extend_recommend",
  "study_pickup_extend_recommend_backup",
] as const;

/**
 * pending をバッチで掃く。1 回の dispatch で複数ラウンド回し、
 * 期限切れ／廃止行が due fetch を塞がないようにする。
 */
async function drainPendingBatches(
  supabase: SupabaseClient,
  opts: {
    selectIds: () => Promise<{ id: string }[] | null>;
    status: "failed" | "cancelled";
    nowIso: string;
    batchSize: number;
    maxRounds: number;
  }
): Promise<number> {
  let purged = 0;
  for (let round = 0; round < opts.maxRounds; round += 1) {
    const ids = await opts.selectIds();
    if (!ids || ids.length === 0) break;
    const { data: updated } = await supabase
      .from("scheduled_pushes")
      .update({
        status: opts.status,
        updated_at: opts.nowIso,
      })
      .in(
        "id",
        ids.map((r) => r.id)
      )
      .eq("status", "pending")
      .select("id");
    purged += updated?.length ?? 0;
    if (ids.length < opts.batchSize) break;
  }
  return purged;
}

/**
 * 期限到来した scheduled_pushes を Web Push 送信。
 * Railway Cron 等から 1 分ごとに呼ぶ（本体は push-poller が ~1s）。
 *
 * 渋滞防止の不変条件:
 * - due 取得は必ず「今−RETRY 〜 今」の fire_at 窓に限定する
 * - 廃止 kind は due 取得から除外する
 * - 期限切れ／廃止 pending は毎 tick 複数バッチで掃く
 * - 期限切れ行が fetch 先頭を占有してはいけない
 * - 同一ユーザーは通知同士を最低 NOTIFICATION_MIN_GAP_MS 空ける
 */
export async function POST(request: Request) {
  const source = pushSourceFromRequest(request);

  if (!authorizeCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isVapidConfigured()) {
    markPushDispatchFailure({
      source,
      kind: "vapid_missing",
      message: "VAPID not configured",
    });
    return NextResponse.json(
      { error: "VAPID not configured" },
      { status: 503 }
    );
  }

  const supabase = createServiceClient();
  if (!supabase) {
    markPushDispatchFailure({
      source,
      kind: "service_role_missing",
      message: "SUPABASE_SERVICE_ROLE_KEY is required for dispatch",
    });
    return NextResponse.json(
      {
        ok: false,
        due: 0,
        sent: 0,
        failed: 0,
        removedSubs: 0,
        error: "SUPABASE_SERVICE_ROLE_KEY is required for dispatch",
      },
      { status: 503 }
    );
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const RETRY_DEADLINE_MS = 10 * 60_000;
  const FETCH_LIMIT = 400;
  const PROCESS_LIMIT = 100;
  const PURGE_BATCH = 500;
  const PURGE_MAX_ROUNDS = 10; // 最大 5000 行／tick
  const oldestAcceptableIso = new Date(
    nowMs - RETRY_DEADLINE_MS
  ).toISOString();
  const obsoleteKindSet = new Set<string>(OBSOLETE_DISPATCH_KINDS);
  // PostgREST `not.in` 用: (a,b,c)
  const obsoleteInList = `(${OBSOLETE_DISPATCH_KINDS.join(",")})`;

  // 1) 期限切れを掃く（due 窓の外。インデックス status+fire_at）
  const expiredPurged = await drainPendingBatches(supabase, {
    batchSize: PURGE_BATCH,
    maxRounds: PURGE_MAX_ROUNDS,
    status: "failed",
    nowIso,
    selectIds: async () => {
      const { data } = await supabase
        .from("scheduled_pushes")
        .select("id")
        .eq("status", "pending")
        .lt("fire_at", oldestAcceptableIso)
        .order("fire_at", { ascending: true })
        .limit(PURGE_BATCH);
      return data;
    },
  });

  // 2) 廃止 kind を掃く（時刻不問）
  const obsoletePurged = await drainPendingBatches(supabase, {
    batchSize: PURGE_BATCH,
    maxRounds: PURGE_MAX_ROUNDS,
    status: "cancelled",
    nowIso,
    selectIds: async () => {
      const { data } = await supabase
        .from("scheduled_pushes")
        .select("id")
        .eq("status", "pending")
        .in("kind", [...OBSOLETE_DISPATCH_KINDS])
        .limit(PURGE_BATCH);
      return data;
    },
  });

  // 3) 配信可能窓内のみ取得（pending、lease 切れ sending、または lease 欠落 sending）
  // H11: attempt_count / lease_until が無い DB ではここで失敗する（migration 未適用）
  const { data: dueRaw, error } = await supabase
    .from("scheduled_pushes")
    .select(
      "id, user_id, title, body, url, kind, fire_at, updated_at, status, attempt_count, lease_until"
    )
    .or(
      `status.eq.pending,and(status.eq.sending,lease_until.lt.${nowIso}),and(status.eq.sending,lease_until.is.null)`
    )
    .lte("fire_at", nowIso)
    .gte("fire_at", oldestAcceptableIso)
    .not("kind", "in", obsoleteInList)
    .order("fire_at", { ascending: true })
    .limit(FETCH_LIMIT);

  if (error) {
    const kind = classifyDispatchDbError(error.message);
    const status = httpStatusForDispatchFailure(kind);
    const hint = recoveryHintForDispatchFailure(kind);
    markPushDispatchFailure({
      source,
      kind,
      message: error.message,
      dueCount: 0,
    });
    console.error("[push/dispatch] due query failed", {
      kind,
      status,
      error: error.message,
      hint,
    });
    return NextResponse.json(
      {
        ok: false,
        error: error.message,
        errorKind: kind,
        recoveryHint: hint,
      },
      { status }
    );
  }

  // 防衛: SQL 除外が効かなくても obsolete を due に載せない
  const due = (dueRaw ?? [])
    .filter((job) => !obsoleteKindSet.has(String(job.kind)))
    .slice(0, PROCESS_LIMIT);

  let sent = 0;
  let failed = expiredPurged;
  let exhausted = 0;
  let retried = 0;
  let deferred = 0;
  let earliestDeferredMs: number | null = null;
  let removedSubs = 0;
  const dueCount = due.length;
  console.info("[push/dispatch] due=", dueCount, "raw=", dueRaw?.length ?? 0, {
    expiredPurged,
    obsoletePurged,
  });

  // 同一ユーザーの最短間隔: 直近 sent + この tick 内の送信時刻
  const lastSentByUser = new Map<string, number>();
  const dueUserIds = [...new Set(due.map((j) => String(j.user_id)))];
  if (dueUserIds.length > 0) {
    const recentSinceIso = new Date(
      nowMs - NOTIFICATION_MIN_GAP_MS
    ).toISOString();
    const { data: recentSent } = await supabase
      .from("scheduled_pushes")
      .select("user_id, updated_at")
      .in("user_id", dueUserIds)
      .eq("status", "sent")
      .gte("updated_at", recentSinceIso);
    for (const row of recentSent ?? []) {
      const uid = String(row.user_id);
      const at = new Date(row.updated_at).getTime();
      if (!Number.isFinite(at)) continue;
      const prev = lastSentByUser.get(uid);
      if (prev == null || at > prev) lastSentByUser.set(uid, at);
    }
  }

  // 各 kind = 予定表スロット。main/backup/soft/soft_backup はすべて別 tag（同等・非上書き）。
  // SW 表示の主識別子は payload.kind。tag は互換・フォールバック。
  const PUSH_TAGS: Record<string, string> = {
    break_five_minutes: "astrofocus-ladder-5min",
    break_five_minutes_backup: "astrofocus-ladder-5min-backup",
    break_five_minutes_soft: "astrofocus-ladder-5min-soft",
    break_five_minutes_soft_backup: "astrofocus-ladder-5min-soft-backup",
    break_three_minutes: "astrofocus-ladder-3min",
    break_three_minutes_backup: "astrofocus-ladder-3min-backup",
    break_three_minutes_soft: "astrofocus-ladder-3min-soft",
    break_one_minute: "astrofocus-ladder-1min",
    break_one_minute_backup: "astrofocus-ladder-1min-backup",
    break_one_minute_soft: "astrofocus-ladder-1min-soft",
    break_one_minute_soft_backup: "astrofocus-ladder-1min-soft-backup",
    break_thirty_seconds: "astrofocus-ladder-30s",
    break_thirty_seconds_backup: "astrofocus-ladder-30s-backup",
    break_end: "astrofocus-ladder-end",
    break_end_backup: "astrofocus-ladder-end-backup",
    break_end_soft: "astrofocus-ladder-end-soft",
    break_end_soft_backup: "astrofocus-ladder-end-soft-backup",
    study_end: "astrofocus-study-end",
    study_end_backup: "astrofocus-study-end-backup",
    crisis_extend: "astrofocus-crisis-extend",
    crisis_extend_backup: "astrofocus-crisis-extend-backup",
    crisis_no_return: "astrofocus-crisis-no-return-1",
    crisis_no_return_backup: "astrofocus-crisis-no-return-1-backup",
    crisis_no_return_2: "astrofocus-crisis-no-return-2",
    crisis_no_return_2_backup: "astrofocus-crisis-no-return-2-backup",
    crisis_no_return_3: "astrofocus-crisis-no-return-3",
    crisis_no_return_3_backup: "astrofocus-crisis-no-return-3-backup",
    crisis_no_return_5: "astrofocus-crisis-no-return-5",
    crisis_no_return_5_backup: "astrofocus-crisis-no-return-5-backup",
    // 旧 kind（互換）。新規予約では使わない
    crisis_no_return_late: "astrofocus-crisis-no-return-late",
    extend_recommend: "astrofocus-extend-recommend",
    extend_recommend_backup: "astrofocus-extend-recommend-backup",
    study_pickup_5min: "astrofocus-ladder-5min",
    study_pickup_5min_backup: "astrofocus-ladder-5min-backup",
    study_pickup_5min_soft: "astrofocus-ladder-5min-soft",
    study_pickup_5min_soft_backup: "astrofocus-ladder-5min-soft-backup",
    study_pickup_3min: "astrofocus-ladder-3min",
    study_pickup_3min_backup: "astrofocus-ladder-3min-backup",
    study_pickup_3min_soft: "astrofocus-ladder-3min-soft",
    study_pickup_1min: "astrofocus-ladder-1min",
    study_pickup_1min_backup: "astrofocus-ladder-1min-backup",
    study_pickup_1min_soft: "astrofocus-ladder-1min-soft",
    study_pickup_1min_soft_backup: "astrofocus-ladder-1min-soft-backup",
    study_pickup_30s: "astrofocus-ladder-30s",
    study_pickup_30s_backup: "astrofocus-ladder-30s-backup",
    study_pickup: "astrofocus-pickup-start",
    study_pickup_backup: "astrofocus-pickup-start-backup",
    study_pickup_soft: "astrofocus-pickup-start-soft",
    study_pickup_soft_backup: "astrofocus-pickup-start-soft-backup",
    study_pickup_extend_recommend: "astrofocus-extend-recommend",
    study_pickup_extend_recommend_backup: "astrofocus-extend-recommend-backup",
    study_pickup_crisis_1: "astrofocus-study-pickup-crisis-1",
    study_pickup_crisis_1_backup: "astrofocus-study-pickup-crisis-1-backup",
    study_pickup_crisis_2: "astrofocus-study-pickup-crisis-2",
    study_pickup_crisis_2_backup: "astrofocus-study-pickup-crisis-2-backup",
    study_pickup_crisis_3: "astrofocus-study-pickup-crisis-3",
    study_pickup_crisis_3_backup: "astrofocus-study-pickup-crisis-3-backup",
    study_pickup_crisis_4: "astrofocus-study-pickup-crisis-4",
    study_pickup_crisis_5: "astrofocus-study-pickup-crisis-5",
    study_pickup_crisis_5_backup: "astrofocus-study-pickup-crisis-5-backup",
    study_pickup_praise_on_time: "astrofocus-study-pickup-praise",
  };

  for (const job of due) {
    const fireAtMs = new Date(job.fire_at).getTime();
    const lateMs = nowMs - fireAtMs;
    const isExpired = lateMs > RETRY_DEADLINE_MS;
    const userId = String(job.user_id);

    if (obsoleteKindSet.has(String(job.kind))) {
      await supabase
        .from("scheduled_pushes")
        .update({
          status: "cancelled",
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id)
        .in("status", ["pending", "sending"]);
      continue;
    }

    // 1通出した直後のまとめ撃ちを禁止（電車ダイヤ並みに最低7秒＝soft間隔）
    const gapPlan = resolvePushMinGapPlan(
      lastSentByUser.get(userId) ?? null,
      Date.now()
    );
    if (gapPlan.action === "defer" && String(job.status ?? "pending") === "pending") {
      const deferIso = new Date(gapPlan.fireAtMs).toISOString();
      const { data: deferredRows } = await supabase
        .from("scheduled_pushes")
        .update({
          fire_at: deferIso,
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id)
        .eq("status", "pending")
        .eq("updated_at", job.updated_at)
        .select("id");
      if (deferredRows && deferredRows.length > 0) {
        deferred += 1;
        // M10: defer は未送信。lastSent を埋めると後続がさらに後ろへずれる
        // M11: 最も早い defer 解除を nextDue に載せる（即時 wake はしない）
        if (
          earliestDeferredMs == null ||
          gapPlan.fireAtMs < earliestDeferredMs
        ) {
          earliestDeferredMs = gapPlan.fireAtMs;
        }
      }
      continue;
    }

    // H11: atomic claim → sending + claim_token + lease
    const claimToken = randomUUID();
    const claimed = await rpcClaimScheduledPush(
      supabase,
      job.id,
      claimToken,
      DISPATCH_CLAIM_LEASE_MS
    );
    if (!claimed) continue;

    const { data: subs } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth, updated_at")
      .eq("user_id", job.user_id)
      .order("updated_at", { ascending: false });

    if (!subs || subs.length === 0) {
      // 未送信の claim — attempt は増やさず pending に戻す（または期限切れなら failed）
      if (isExpired) {
        if (await rpcCompleteFailed(supabase, job.id, claimToken, "no-subs")) {
          failed += 1;
        }
      } else {
        if (
          await rpcReleaseRetry(supabase, job.id, claimToken, "no-subs")
        ) {
          retried += 1;
        }
      }
      continue;
    }

    // 実際の送信試行を数える（claim だけでは数えない）
    const began = await rpcBeginAttempt(supabase, job.id, claimToken);
    if (!began) {
      // 上限到達 or token 喪失 → 結果不明として exhausted（成功後 failed 禁止）
      const exhaustedOk = await rpcCompleteExhausted(
        supabase,
        job.id,
        claimToken,
        "begin-attempt-rejected"
      );
      if (exhaustedOk) exhausted += 1;
      continue;
    }
    const attemptCount = Number(began.attempt_count ?? 1);

    let anyOk = false;
    const kind = String(job.kind);
    const baseTag = PUSH_TAGS[kind] ?? `astrofocus-${kind}`;
    const tag = baseTag;
    const payload = {
      title: job.title,
      body: job.body,
      url: job.url,
      tag,
      kind,
      renotify: true as const,
    };

    const trySendOnce = async (): Promise<boolean> => {
      for (const sub of subs) {
        const result = await sendWebPush(
          {
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
          payload
        );
        if (result.ok) return true;
        if (result.gone) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
          removedSubs += 1;
          continue;
        }
      }
      return false;
    };

    anyOk = await trySendOnce();
    const missAttempts = resolveMissRecoveryAttempts(anyOk, isExpired);
    for (let i = 0; i < missAttempts && !anyOk; i += 1) {
      await new Promise((r) => setTimeout(r, DISPATCH_MISS_RECOVERY_GAP_MS));
      anyOk = await trySendOnce();
      if (anyOk) {
        console.info("[push/dispatch] miss-recovery ok", {
          id: job.id,
          kind,
          attempt: i + 1,
          lateMs,
        });
      }
    }

    const completion = resolveClaimedJobCompletion({
      pushOk: anyOk,
      isExpired,
      attemptCount,
    });

    if (completion === "mark-sent") {
      // 送信成功確認後は failed に落とさない。token 付き sent を粘る。
      const marked = await rpcCompleteSent(supabase, job.id, claimToken);
      if (marked) {
        sent += 1;
        lastSentByUser.set(userId, Date.now());
      } else {
        // DB 障害 / 新 worker 所有 — 成功済みを failed にしない
        console.warn(
          "[push/dispatch] push ok but sent not recorded (no failed fallback)",
          { id: job.id, claimToken }
        );
        lastSentByUser.set(userId, Date.now());
      }
    } else if (completion === "retry-pending") {
      if (await rpcReleaseRetry(supabase, job.id, claimToken, "send-miss")) {
        retried += 1;
      }
    } else if (completion === "mark-exhausted") {
      if (
        await rpcCompleteExhausted(
          supabase,
          job.id,
          claimToken,
          "max-attempts-unknown-or-clear"
        )
      ) {
        exhausted += 1;
      }
    } else {
      // mark-failed: 明確な失敗＋期限切れ or 上限
      if (
        await rpcCompleteFailed(supabase, job.id, claimToken, "send-failed")
      ) {
        failed += 1;
      }
    }
  }

  // 次の定時発車: poller が fire_at ちょうどに起きられるように返す
  let nextDueAtMs: number | null = null;
  {
    const { data: nextRow } = await supabase
      .from("scheduled_pushes")
      .select("fire_at")
      .eq("status", "pending")
      .gt("fire_at", nowIso)
      .not("kind", "in", obsoleteInList)
      .order("fire_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextRow?.fire_at) {
      const t = new Date(nextRow.fire_at).getTime();
      if (Number.isFinite(t)) nextDueAtMs = t;
    }
  }

  // 未達 pending が残っているときは poller を即起こす（次の定時まで寝ない）
  // M11: dueTruncated/retried のみ即時 wake。deferred は defer 解除時刻を nextDue に反映
  const dueTruncated = (dueRaw?.length ?? 0) > PROCESS_LIMIT;
  const wakePlan = resolveDispatchWakePlan({
    nowMs,
    nextDueAtMs,
    retried,
    dueTruncated,
    earliestDeferredMs,
  });
  const wakeNow = wakePlan.wakeNow;
  nextDueAtMs = wakePlan.nextDueAtMs;

  // H10: cron 単独（〜1分）だと soft/backup(+7s) が遅れる → 近接 due を同一プロセスで起こす
  const sourceHeader = request.headers.get("x-push-source") ?? "";
  const isCronLike = sourceHeader !== "poller";
  if (isCronLike && nextDueAtMs != null) {
    scheduleCronFollowupDispatch(
      request.url,
      request.headers.get("authorization"),
      nextDueAtMs
    );
  }

  markPushDispatchSuccess({
    dueCount,
    source,
    sent,
    failed,
    exhausted,
    retried,
    deferred,
  });
  console.info("[push/dispatch] done", {
    due: dueCount,
    sent,
    failed,
    exhausted,
    retried,
    deferred,
    removedSubs,
    expiredPurged,
    obsoletePurged,
    nextDueAtMs,
    wakeNow,
  });
  return NextResponse.json({
    ok: true,
    due: dueCount,
    sent,
    failed,
    exhausted,
    retried,
    deferred,
    removedSubs,
    expiredPurged,
    obsoletePurged,
    nextDueAtMs,
    wakeNow,
  });
}

export async function GET(request: Request) {
  return POST(request);
}
