/**
 * Next.js と並列で動く Web Push ポーラー。
 *
 * 電車ダイヤ方針:
 * - 基本は高頻度ポーリング（既定 500ms）
 * - dispatch が次の fire_at を返したら、その直前に起きる（早起きしすぎない）
 * - 1 tick = 1 dispatch（まとめ drain で遅延を広げない）
 * cron-job.org（1分間隔）はバックアップ。
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const port = String(process.env.PORT || 3000);
/** 次 due が遠いときの最大間隔。短いほど定時に近い */
const POLL_MS = Number(process.env.PUSH_POLL_INTERVAL_MS || 500);
const MIN_SLEEP_MS = 50;

function startNext() {
  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "start", "-p", port], {
    cwd: root,
    env: process.env,
    stdio: "inherit",
  });
  child.on("exit", (code, signal) => {
    if (signal) {
      console.error(`[push-poller] next exited signal=${signal}`);
      process.exit(1);
    }
    process.exit(code ?? 1);
  });
  return child;
}

async function waitForNext(timeoutMs = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
        redirect: "manual",
      });
      // boot grace 中も 200。アプリが応答すればOK
      if (res.status > 0) return;
    } catch {
      /* still booting */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("[push-poller] Next.js did not become ready in time");
}

async function runDispatchOnce() {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) {
    console.error("[push-poller] CRON_SECRET missing — cannot dispatch");
    process.exit(1);
  }
  const res = await fetch(`http://127.0.0.1:${port}/api/push/dispatch`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
      "X-Push-Source": "poller",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401) {
    console.error("[push-poller] CRON_SECRET rejected (401) — exiting");
    process.exit(1);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.warn(
      `[push-poller] dispatch HTTP ${res.status} ${text.slice(0, 200)}`
    );
    return { due: 0, ok: false, nextDueAtMs: null };
  }
  const json = await res.json().catch(() => null);
  if (json && (json.due ?? 0) > 0) {
    console.info("[push-poller] dispatched", json);
  }
  const nextDueAtMs =
    json?.nextDueAtMs != null && Number.isFinite(Number(json.nextDueAtMs))
      ? Number(json.nextDueAtMs)
      : null;
  return {
    due: Number(json?.due ?? 0),
    ok: true,
    nextDueAtMs,
  };
}

function sleepMsUntilNextDue(nextDueAtMs) {
  if (nextDueAtMs == null) return POLL_MS;
  const until = nextDueAtMs - Date.now();
  if (!Number.isFinite(until)) return POLL_MS;
  // 定時の直前〜最大 POLL_MS。過ぎていれば即再ポーリング
  if (until <= 0) return MIN_SLEEP_MS;
  return Math.min(POLL_MS, Math.max(MIN_SLEEP_MS, until));
}

async function pollLoop() {
  try {
    await waitForNext();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exit(1);
  }
  console.info(
    `[push-poller] ready — timetable poll max ${POLL_MS}ms (wake on next fire_at; cron is backup)`
  );
  for (;;) {
    let nextDueAtMs = null;
    try {
      // 1 tick = 1 dispatch。まとめ drain で次の定時を遅らせない
      const result = await runDispatchOnce();
      nextDueAtMs = result.nextDueAtMs;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn("[push-poller] tick failed:", message);
    }
    const sleepMs = sleepMsUntilNextDue(nextDueAtMs);
    await new Promise((r) => setTimeout(r, sleepMs));
  }
}

startNext();
void pollLoop();
