"use client";

import { useEffect, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useTranslation } from "@/components/LocaleProvider";
import { useAuth } from "@/components/AuthProvider";
import { LoadingScreen } from "@/components/LoadingScreen";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import {
  emptyMinimalStages,
  listenMinimalSwEvents,
  pollMinimalSendResult,
  registerMinimalSubscription,
  startMinimalDelayedPush,
  type MinimalProbeUiState,
  type MinimalStageKey,
} from "@/lib/push/minimalProbeClient";

const STAGE_ORDER: MinimalStageKey[] = [
  "subscriptionRegistered",
  "subscriptionInDb",
  "pushSendSuccess",
  "swReceived",
  "notificationShown",
];

function statusLabel(
  status: MinimalProbeUiState[MinimalStageKey]["status"],
  t: (k: string) => string
): string {
  if (status === "ok") return t("pushMinimal.statusOk");
  if (status === "fail") return t("pushMinimal.statusFail");
  if (status === "waiting") return t("pushMinimal.statusWaiting");
  return t("pushMinimal.statusPending");
}

export default function PushMinimalPage() {
  const { t } = useTranslation();
  const router = useAppRouter();
  const { user, isGuest, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [stages, setStages] = useState<MinimalProbeUiState>(emptyMinimalStages);
  const [note, setNote] = useState("");

  useEffect(() => {
    return listenMinimalSwEvents((stage, ok, detail) => {
      setStages((prev) => ({
        ...prev,
        [stage]: {
          status: ok ? "ok" : "fail",
          detail,
        },
      }));
    });
  }, []);

  if (loading) return <LoadingScreen />;

  if (isGuest || !user) {
    return (
      <div className="app-screen-shell cosmos-navy-bg overflow-y-auto px-5 pt-[max(4.75rem,calc(env(safe-area-inset-top)+3.75rem))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-md mx-auto v4-hero-card px-4 py-5 text-center">
          <p className="text-sm font-bold mb-3">{t("pushMinimal.loginRequired")}</p>
          <button
            type="button"
            className="v4-btn-gradient-study v4-btn-tap w-full py-3 text-sm font-bold"
            onClick={() => router.push("/login")}
          >
            {t("login.signInWithGoogle")}
          </button>
        </div>
      </div>
    );
  }

  const runProbe = async () => {
    emitTapFeedback("light");
    setBusy(true);
    setNote("");
    setStages(emptyMinimalStages());

    const reg = await registerMinimalSubscription();
    setStages((prev) => ({
      ...prev,
      subscriptionRegistered: reg.stages.subscriptionRegistered,
      subscriptionInDb: reg.stages.subscriptionInDb,
    }));
    if (!reg.ok) {
      setNote(reg.error ?? t("pushMinimal.failed"));
      setBusy(false);
      return;
    }

    const started = await startMinimalDelayedPush();
    if (!started.ok) {
      setStages((prev) => ({
        ...prev,
        subscriptionInDb: {
          status: started.subscriptionInDb ? "ok" : "fail",
          detail: started.error,
        },
        pushSendSuccess: {
          status: "fail",
          detail: started.error,
        },
      }));
      setNote(started.error ?? t("pushMinimal.failed"));
      setBusy(false);
      return;
    }

    setStages((prev) => ({
      ...prev,
      subscriptionInDb: { status: "ok" },
      pushSendSuccess: {
        status: "waiting",
        detail: t("pushMinimal.waitSend"),
      },
      swReceived: { status: "waiting", detail: t("pushMinimal.waitSw") },
      notificationShown: {
        status: "waiting",
        detail: t("pushMinimal.waitNotify"),
      },
    }));
    setNote(t("pushMinimal.queued"));

    if (started.probeId) {
      const send = await pollMinimalSendResult(started.probeId);
      setStages((prev) => ({
        ...prev,
        pushSendSuccess: {
          status: send.ok ? "ok" : "fail",
          detail: send.detail,
        },
      }));
      if (!send.ok) {
        setNote(send.detail ?? t("pushMinimal.failed"));
      } else {
        setNote(t("pushMinimal.sentWaitingDevice"));
      }
    }

    setBusy(false);
  };

  return (
    <div className="app-screen-shell cosmos-navy-bg">
      <main className="max-w-md mx-auto px-5 pt-[max(4.75rem,calc(env(safe-area-inset-top)+3.75rem))] pb-[max(0.75rem,env(safe-area-inset-bottom))] flex-1 min-h-0 w-full overflow-y-auto">
        <p className="text-[0.65rem] font-bold text-muted tracking-[0.12em] mb-1">
          {t("pushMinimal.eyebrow")}
        </p>
        <h1 className="text-2xl font-bold mb-2">
          <span className="v4-title-gradient">{t("pushMinimal.title")}</span>
        </h1>
        <p className="text-xs text-muted leading-relaxed mb-5 whitespace-pre-line">
          {t("pushMinimal.description")}
        </p>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runProbe()}
          className="v4-btn-gradient-study v4-btn-tap w-full py-3.5 text-sm font-bold disabled:opacity-50 mb-5"
        >
          {busy ? t("common.loading") : t("pushMinimal.cta")}
        </button>

        <ul className="v4-hero-card px-4 py-4 space-y-3 mb-4">
          {STAGE_ORDER.map((key) => {
            const row = stages[key];
            return (
              <li key={key} className="flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full text-[0.65rem] font-bold ${
                    row.status === "ok"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : row.status === "fail"
                        ? "bg-red-500/20 text-red-300"
                        : row.status === "waiting"
                          ? "bg-amber-500/20 text-amber-200"
                          : "bg-white/10 text-muted"
                  }`}
                >
                  {row.status === "ok"
                    ? "✓"
                    : row.status === "fail"
                      ? "!"
                      : "·"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">
                    {t(`pushMinimal.stages.${key}`)}
                  </p>
                  <p className="text-[0.7rem] text-muted">
                    {statusLabel(row.status, t)}
                    {row.detail ? ` — ${row.detail}` : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>

        {note ? (
          <p className="text-xs text-muted leading-relaxed whitespace-pre-line">
            {note}
          </p>
        ) : null}

        <p className="mt-6 text-[0.7rem] text-muted leading-relaxed whitespace-pre-line">
          {t("pushMinimal.consoleHint")}
        </p>
      </main>
    </div>
  );
}
