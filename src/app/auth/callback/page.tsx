"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AstrofocusSpinner } from "@/components/AstrofocusSpinner";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useAuth } from "@/components/AuthProvider";
import { useTranslation } from "@/components/LocaleProvider";
import { resolvePostAuthPath } from "@/lib/onboardingGate";
import { clearGuestMode } from "@/lib/guestMode";
import { createClient } from "@/lib/supabase/client";
import { useAppStore } from "@/store/useAppStore";

function AuthLoading() {
  const { t } = useTranslation();
  return (
    <div
      className="app-screen-shell app-screen-shell--center cosmos-navy-bg gap-3"
      role="status"
      aria-busy="true"
      aria-label={t("common.signingIn")}
    >
      <AstrofocusSpinner size="lg" />
      <p className="text-sm text-muted">{t("common.signingIn")}</p>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <CallbackHandler />
    </Suspense>
  );
}

function CallbackHandler() {
  const router = useAppRouter();
  const searchParams = useSearchParams();
  const { t } = useTranslation();
  const { user, hydrateComplete, supabaseUrl, supabaseAnonKey, configError } = useAuth();
  const [done, setDone] = useState(false);
  const exchanging = useRef(false);

  const supabase = useMemo(
    () =>
      configError ? null : createClient(supabaseUrl, supabaseAnonKey),
    [supabaseUrl, supabaseAnonKey, configError]
  );

  useEffect(() => {
    if (configError) {
      router.replace("/login?error=config");
    }
  }, [configError, router]);

  useEffect(() => {
    if (done || exchanging.current || !supabase) return;

    const run = async () => {
      exchanging.current = true;
      try {
        const oauthError =
          searchParams.get("error_description") ?? searchParams.get("error");
        if (oauthError) {
          router.replace(
            `/login?error=auth&message=${encodeURIComponent(oauthError)}`
          );
          return;
        }

        const code = searchParams.get("code");
        if (!code) {
          router.replace("/login?error=auth");
          return;
        }

        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          router.replace(
            `/login?error=auth&message=${encodeURIComponent(error.message)}`
          );
          return;
        }

        clearGuestMode();

        // GET /api/user-data が行を自動作成するため任意
        await fetch("/api/auth/setup", { method: "POST" }).catch(() => {});

        setDone(true);
      } finally {
        exchanging.current = false;
      }
    };

    run();
  }, [done, supabase, searchParams, router]);

  useEffect(() => {
    if (!done || !hydrateComplete || !user) return;
    router.replace(
      resolvePostAuthPath(user.uid, useAppStore.getState().profile, useAppStore.getState())
    );
  }, [done, hydrateComplete, user, router]);

  return (
    <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg">
      <p className="text-sm text-muted">{t("common.signingIn")}</p>
    </div>
  );
}
