"use client";

import { useEffect, useState } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useTranslation } from "@/components/LocaleProvider";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAuth } from "@/components/AuthProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import {
  HOME_PATH,
  ONBOARDING_PATH,
  hasSetupInfo,
  markPushPromptSeen,
} from "@/lib/onboardingGate";
import {
  enableWebPushFromUserGesture,
  ensurePushSubscription,
  isWebPushSupported,
} from "@/lib/push/client";
import {
  isLikelyAndroid,
  isLikelyIos,
  isStandaloneDisplay,
} from "@/lib/pwaInstall";
import { useAppStore } from "@/store/useAppStore";

/**
 * アカウント登録直後（初期設定より前）: ホーム追加＋通知許可の案内。
 * ブラウザの許可ダイアログはジェスチャー必須のため、自動では出さない。
 */
export default function SetupPushPage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { user, loading, isGuest } = useAuth();
  const profile = useAppStore((s) => s.profile);
  const setupDone = hasSetupInfo(profile);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<
    "idle" | "enabled" | "denied" | "unsupported"
  >("idle");
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  const [android, setAndroid] = useState(false);
  const [envReady, setEnvReady] = useState(false);

  const finishPromptAndGo = () => {
    if (user) markPushPromptSeen(user.uid);
    if (!hasSetupInfo(useAppStore.getState().profile)) {
      router.replace(ONBOARDING_PATH);
      return;
    }
    router.replace(HOME_PATH);
  };

  useEffect(() => {
    setStandalone(isStandaloneDisplay());
    setIos(isLikelyIos());
    setAndroid(isLikelyAndroid());
    setEnvReady(true);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (isGuest || !user) {
      router.replace("/login");
      return;
    }

    if (!isWebPushSupported()) {
      setStatus("unsupported");
      return;
    }
    if (typeof Notification === "undefined") {
      setStatus("unsupported");
      return;
    }
    if (Notification.permission === "granted") {
      setStatus("enabled");
      // ホーム画面から開いていないときは案内を残す（自動スキップしない）
      if (isStandaloneDisplay()) {
        void ensurePushSubscription()
          .catch(() => null)
          .finally(() => {
            finishPromptAndGo();
          });
      }
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("denied");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, isGuest, user, router]);

  if (loading || !user || isGuest) {
    return <LoadingScreen />;
  }

  const onEnable = async () => {
    emitTapFeedback("study");
    setBusy(true);
    setMessage("");
    const result = await enableWebPushFromUserGesture();
    setBusy(false);

    if (result.ok) {
      setStatus("enabled");
      setMessage(t("push.enabled"));
      window.setTimeout(() => finishPromptAndGo(), 600);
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
    setMessage(t("push.enableFailed"));
  };

  const title = setupDone ? t("push.setupTitle") : t("push.preSetupTitle");
  const eyebrow = setupDone
    ? t("push.setupEyebrow")
    : t("push.preSetupEyebrow");
  const description = setupDone
    ? t("push.setupDescription")
    : t("push.preSetupDescription");
  const cardTitle = setupDone ? t("push.title") : t("push.preSetupCardTitle");

  const showA2hsGuide =
    envReady &&
    !standalone &&
    (ios || android || !isWebPushSupported());
  const canContinueWithoutEnable =
    status === "enabled" ||
    status === "denied" ||
    status === "unsupported";

  return (
    <div className="app-screen-shell cosmos-navy-bg overflow-y-auto px-5 pt-[max(2.5rem,calc(env(safe-area-inset-top)+1.5rem))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-md mx-auto">
        <header className="mb-6 text-center">
          <p className="text-xs font-bold tracking-[0.14em] text-muted mb-1">
            {eyebrow}
          </p>
          <h1 className="text-2xl font-bold mb-1">
            <span className="v4-title-gradient">{title}</span>
          </h1>
        </header>

        <div className="v4-hero-card v4-hero-card--study px-5 py-6 mb-4">
          <p className="text-sm font-bold mb-2">{cardTitle}</p>
          <p className="text-xs text-muted leading-relaxed whitespace-pre-line">
            {description}
          </p>
        </div>

        {showA2hsGuide ? (
          <div className="sketch-border bg-card/80 px-5 py-5 mb-6 text-left">
            <p className="text-sm font-bold mb-2">{t("push.a2hsTitle")}</p>
            <p className="text-xs text-muted leading-relaxed mb-3 whitespace-pre-line">
              {t("push.a2hsWhy")}
            </p>
            <ol className="text-xs text-foreground/90 leading-relaxed space-y-2 list-decimal list-inside mb-3">
              {ios ? (
                <>
                  <li>{t("push.a2hsIosStep1")}</li>
                  <li>{t("push.a2hsIosStep2")}</li>
                  <li>{t("push.a2hsIosStep3")}</li>
                </>
              ) : android ? (
                <>
                  <li>{t("push.a2hsAndroidStep1")}</li>
                  <li>{t("push.a2hsAndroidStep2")}</li>
                  <li>{t("push.a2hsAndroidStep3")}</li>
                </>
              ) : (
                <>
                  <li>{t("push.a2hsGenericStep1")}</li>
                  <li>{t("push.a2hsGenericStep2")}</li>
                </>
              )}
            </ol>
            <p className="text-xs text-muted leading-relaxed whitespace-pre-line">
              {t("push.a2hsAfterHint")}
            </p>
          </div>
        ) : null}

        {standalone ? (
          <p className="text-xs text-muted leading-relaxed mb-4 px-1 text-center">
            {t("push.standaloneReadyHint")}
          </p>
        ) : null}

        {message ? (
          <p className="text-xs text-muted leading-relaxed mb-4 px-1">
            {message}
          </p>
        ) : null}

        <div className="flex flex-col gap-3">
          {status !== "enabled" && status !== "unsupported" ? (
            <button
              type="button"
              disabled={busy || status === "denied"}
              onClick={() => void onEnable()}
              className="v4-btn-gradient-study v4-btn-tap w-full py-3.5 text-sm font-bold disabled:opacity-50"
            >
              {busy ? t("common.loading") : t("push.enableCta")}
            </button>
          ) : null}

          {status === "enabled" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void ensurePushSubscription()
                  .catch(() => null)
                  .finally(() => finishPromptAndGo());
              }}
              className="v4-btn-gradient-study v4-btn-tap w-full py-3.5 text-sm font-bold disabled:opacity-50"
            >
              {t("common.continue")}
            </button>
          ) : null}

          {canContinueWithoutEnable && status !== "enabled" ? (
            <button
              type="button"
              disabled={busy}
              onClick={finishPromptAndGo}
              className="v4-btn-gradient-study v4-btn-tap w-full py-3.5 text-sm font-bold disabled:opacity-50"
            >
              {t("common.continue")}
            </button>
          ) : null}

          {/* 失敗時・案内中も先へ進める（以前のスキップ動線） */}
          {status === "idle" || message ? (
            <button
              type="button"
              disabled={busy}
              onClick={finishPromptAndGo}
              className="v4-btn-tap w-full py-3 text-sm font-bold text-muted border border-white/10 rounded-xl disabled:opacity-50"
            >
              {t("common.skip")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
