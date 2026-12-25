"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useAuth } from "@/components/AuthProvider";
import { useTranslation } from "@/components/LocaleProvider";
import { copyCurrentUrl, detectInAppBrowser } from "@/lib/inAppBrowser";
import { resolvePostAuthPath } from "@/lib/onboardingGate";
import { useAppStore } from "@/store/useAppStore";

function LoginShell({ children }: { children: ReactNode }) {
  return (
    <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg px-5">
      <div className="max-w-sm w-full text-center">{children}</div>
    </div>
  );
}

export default function LoginPage() {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { user, isGuest, loading, hydrateComplete, configError, signInWithGoogle, startGuestSession } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [inAppBrowser, setInAppBrowser] = useState<{
    isInApp: boolean;
    appName: string | null;
  }>({ isInApp: false, appName: null });
  const [urlCopied, setUrlCopied] = useState(false);
  const [clientReady, setClientReady] = useState(false);

  useEffect(() => {
    setClientReady(true);
    setInAppBrowser(detectInAppBrowser());
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    const msg = params.get("message");
    if (err === "config" && msg) {
      setError(decodeURIComponent(msg));
    } else if (err === "auth") {
      setError(
        msg
          ? decodeURIComponent(msg)
          : t("login.signInFailed")
      );
    }
  }, [t]);

  useEffect(() => {
    if (loading || isGuest) return;
    if (!user || !hydrateComplete) return;
    router.replace(
      resolvePostAuthPath(user.uid, useAppStore.getState().profile, useAppStore.getState())
    );
  }, [loading, user, isGuest, hydrateComplete, router]);

  const handleStartGuest = () => {
    startGuestSession();
    router.replace("/home");
  };

  if (
    !clientReady ||
    loading ||
    (user && !hydrateComplete)
  ) {
    return (
      <LoginShell>
        <h1 className="text-2xl font-bold mb-10">AstroFocus</h1>
        <p className="text-sm text-muted">{t("common.loading")}</p>
      </LoginShell>
    );
  }

  const handleLogin = async () => {
    if (inAppBrowser.isInApp) return;
    if (configError) {
      setError(configError);
      return;
    }
    setError(null);
    setSigningIn(true);
    const err = await signInWithGoogle();
    if (err) {
      setError(err);
      setSigningIn(false);
    }
  };

  const handleCopyUrl = async () => {
    const ok = await copyCurrentUrl();
    setUrlCopied(ok);
    if (ok) {
      window.setTimeout(() => setUrlCopied(false), 3000);
    }
  };

  return (
    <LoginShell>
      <h1 className="text-2xl font-bold mb-10">AstroFocus</h1>

      {inAppBrowser.isInApp ? (
        <div className="sketch-border bg-card p-6 mb-4 text-left">
          <p className="text-sm font-bold text-foreground mb-3 whitespace-pre-line">
            {t("login.inAppNoGoogle", {
              app: inAppBrowser.appName ?? t("common.app"),
            })}
          </p>
          <p className="text-xs text-muted leading-relaxed mb-4">
            {t("login.inAppPolicy")}
          </p>
          <button
            type="button"
            onClick={handleStartGuest}
            className="v4-btn-gradient-study v4-btn-tap w-full py-3.5 text-sm font-bold mb-4"
          >
            {t("login.startWithoutSignInArrow")}
          </button>
          <p className="text-xs text-muted leading-relaxed mb-3">
            {t("login.openInSafari")}
          </p>
          <ol className="text-xs text-muted leading-relaxed space-y-2 mb-5 list-decimal list-inside">
            <li>{t("login.stepMenu")}</li>
            <li>{t("login.stepSafari")}</li>
            <li>{t("login.stepGoogle")}</li>
          </ol>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="sketch-btn w-full py-3 text-sm font-semibold"
          >
            {urlCopied ? t("login.urlCopied") : t("login.copyUrl")}
          </button>
        </div>
      ) : (
        <div className="sketch-border bg-card p-8 mb-4">
          <p className="text-sm mb-6 whitespace-pre-line">
            {t("login.startWithGoogle")}
          </p>
          <button
            onClick={handleLogin}
            disabled={!!configError || signingIn}
            className="sketch-btn sketch-btn-primary w-full py-4 text-base flex items-center justify-center gap-3 disabled:opacity-50"
          >
            <GoogleIcon />
            {signingIn ? t("login.redirectingToGoogle") : t("login.signInWithGoogle")}
          </button>
        </div>
      )}

      {!inAppBrowser.isInApp ? (
        <button
          type="button"
          onClick={handleStartGuest}
          className="sketch-btn w-full py-3.5 text-sm font-semibold text-muted mb-4"
        >
          {t("login.startWithoutSignIn")}
        </button>
      ) : null}

      {(configError || error) && !inAppBrowser.isInApp && (
        <p className="text-xs text-red-600 mb-4 px-2">
          {configError ? t(configError) : error}
        </p>
      )}

      <p className="text-xs text-muted">
        {t("login.guestDataWarning")}
      </p>
    </LoginShell>
  );
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}
