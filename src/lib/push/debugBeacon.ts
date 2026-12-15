/**
 * 一時的な free-time Push 診断用。
 * スケジュール／購読／VAPID／dispatch の挙動は変えない（fire-and-forget）。
 */

const ALLOWED_KEYS = new Set([
  "value",
  "endsAt",
  "isFreeTime",
  "awaitingContinue",
  "intentionalHome",
  "nowMs",
  "permission",
  "permissionGranted",
  "hasSubscription",
  "currentGeneration",
  "capturedGeneration",
  "stale",
  "phase",
  "shortCircuit",
  "itemCount",
  "from",
  "to",
  "reason",
  "returned",
  "timerEndsAtNull",
  "timerEndsAt",
  "lastScheduledEndsAt",
  "epoch",
  "url",
  "method",
  "groupKey",
  "fireAt",
  "fireAtMin",
  "fireAtMax",
  "httpStatus",
  "ok",
  "okCount",
  "total",
  "skipCount",
  "error",
  "networkError",
  "delay",
  "requiredReady",
  "softIncomplete",
  "firstFireAt",
]);

export type FreeTimePushDebugStage =
  | "alive-changed"
  | "schedule-effect"
  | "prepare-phase"
  | "sync-start"
  | "permission"
  | "subscription"
  | "stale"
  | "short-circuit"
  | "window-expired"
  | "desired-null"
  | "schedule-start"
  | "schedule-batch-fetch"
  | "schedule-batch-result"
  | "schedule-batch-skip";

function sanitizeFields(
  fields: Record<string, unknown>
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, raw] of Object.entries(fields)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (raw === null || raw === undefined) {
      out[key] = null;
      continue;
    }
    if (
      typeof raw === "boolean" ||
      typeof raw === "number" ||
      typeof raw === "string"
    ) {
      if (typeof raw === "string") {
        out[key] = raw.slice(0, 120);
      } else {
        out[key] = raw;
      }
    }
  }
  return out;
}

/** 失敗してもスケジュールを止めない */
export function emitFreeTimePushDebugBeacon(
  stage: FreeTimePushDebugStage,
  fields: Record<string, unknown> = {}
): void {
  if (typeof window === "undefined") return;
  try {
    void fetch("/api/push/debug-beacon", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stage,
        ...sanitizeFields(fields),
        clientAt: Date.now(),
      }),
      keepalive: true,
    }).catch(() => {
      /* ignore */
    });
  } catch {
    /* ignore */
  }
}
