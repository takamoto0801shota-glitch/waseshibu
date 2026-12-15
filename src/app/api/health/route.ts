import { getClientBuildId } from "@/lib/bootRecovery";
import { getPushDispatchHeartbeat } from "@/lib/push/dispatchHeartbeat";
import { isVapidConfigured } from "@/lib/push/vapid";

export async function GET() {
  const push = getPushDispatchHeartbeat();
  const vapid = isVapidConfigured();
  const cronSecret = Boolean(process.env.CRON_SECRET);
  // 成功心拍が新しいこと（失敗だけの到達では ok にしない）
  const pushOk = vapid && cronSecret && push.ok;
  const httpStatus = pushOk || push.inBootGrace ? 200 : 503;

  return Response.json(
    {
      status: pushOk ? "ok" : "degraded",
      buildId: getClientBuildId(),
      push: {
        ok: pushOk,
        vapidConfigured: vapid,
        cronSecretConfigured: cronSecret,
        lastDispatchAtMs: push.lastDispatchAtMs || null,
        lastSuccessAtMs: push.lastSuccessAtMs || null,
        lastFailureAtMs: push.lastFailureAtMs || null,
        lastFailureKind: push.lastFailureKind,
        lastFailureMessage: push.lastFailureMessage,
        consecutiveFailures: push.consecutiveFailures,
        lastDispatchDue: push.lastDispatchDue,
        lastStats: push.lastStats,
        inBootGrace: push.inBootGrace,
        stale: push.stale,
      },
    },
    {
      status: httpStatus,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
