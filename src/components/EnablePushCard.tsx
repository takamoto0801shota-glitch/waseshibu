"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { useAuth } from "@/components/AuthProvider";
import {
  enableWebPushFromUserGesture,
  isWebPushSupported,
  sendTestPush,
} from "@/lib/push/client";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

/**
 * マイページ用: ユーザー操作でのみ通知許可を求める
 * （ページロード時の自動プロンプトはしない）
 */
export function EnablePushCard() {
  const { t } = useTranslation();
  const { user, isGuest } = useAuth();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "enabled" | "denied" | "unsupported" | "error"
  >("idle");
  const [message, setMessage] = useState("");
  const supported = isWebPushSupported();

  useEffect(() => {
    if (!supported) {
      setStatus("unsupported");
      return;
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      setStatus("enabled");
    } else if (
      typeof Notification !== "undefined" &&
      Notification.permission === "denied"
    ) {
      setStatus("denied");
    }
  }, [supported]);

  if (isGuest || !user) return null;

  const onEnable = async () => {
    emitTapFeedback("light");
    setBusy(true);
    setMessage("");
    const result = await enableWebPushFromUserGesture();
    setBusy(false);
    if (result.ok) {
      setStatus("enabled");
      setMessage(t("push.enabled"));
      return;
    }
    if (result.permission === "denied") {
      setStatus("denied");
      setMessage(t("push.denied"));
      return;
    }
    if (result.permission === "unsupported") {
      setStatus("unsupported");
      setMessage(t("push.unsupported"));
      return;
    }
    setStatus("error");
    setMessage(t("push.enableFailed"));
  };

  const onTest = async () => {
    emitTapFeedback("light");
    setBusy(true);
    const result = await sendTestPush();
    setBusy(false);
    setMessage(result.ok ? t("push.testSent") : t("push.testFailed"));
  };

  return (
    <div className="v4-hero-card px-4 py-4 mb-5">
      <p className="text-[0.65rem] font-bold text-muted tracking-[0.12em] mb-1">
        {t("push.eyebrow")}
      </p>
      <p className="text-sm font-bold mb-1">{t("push.title")}</p>
      <p className="text-xs text-muted leading-relaxed mb-4 whitespace-pre-line">
        {t("push.description")}
      </p>

      {status !== "enabled" ? (
        <button
          type="button"
          disabled={busy || status === "unsupported" || status === "denied"}
          onClick={() => void onEnable()}
          className="v4-btn-gradient-study v4-btn-tap w-full py-3 text-sm font-bold disabled:opacity-50"
        >
          {busy ? t("common.loading") : t("push.enableCta")}
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onTest()}
          className="v4-btn-tap w-full py-3 text-sm font-bold border border-white/15 rounded-xl bg-white/5 disabled:opacity-50"
        >
          {busy ? t("common.loading") : t("push.testCta")}
        </button>
      )}

      {message ? (
        <p className="mt-3 text-xs text-muted leading-relaxed">{message}</p>
      ) : null}

      {status === "enabled" ? (
        <a
          href="/push-minimal"
          className="mt-3 block text-center text-xs font-bold text-muted underline underline-offset-2"
        >
          {t("push.minimalProbeLink")}
        </a>
      ) : null}
    </div>
  );
}
