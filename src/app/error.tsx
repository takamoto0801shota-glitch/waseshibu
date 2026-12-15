"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useTranslation } from "@/components/LocaleProvider";
import {
  attemptBootRecovery,
  isStaleAssetError,
} from "@/lib/bootRecovery";
import { HOME_PATH } from "@/lib/onboardingGate";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useTranslation();
  const tried = useRef(false);

  useEffect(() => {
    console.error("[AstroFocus] client error", error);
    if (tried.current) return;
    if (!isStaleAssetError(error)) return;
    tried.current = true;
    void attemptBootRecovery("app-error-boundary");
  }, [error]);

  const onRetry = () => {
    if (isStaleAssetError(error)) {
      void attemptBootRecovery("app-error-retry");
      return;
    }
    reset();
  };

  return (
    <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg px-6">
      <div className="max-w-sm w-full text-center sketch-border bg-card px-6 py-8">
        <h1 className="text-lg font-bold mb-3">{t("common.loadFailed")}</h1>
        <p className="text-sm text-muted leading-relaxed mb-6 whitespace-pre-line">
          {t("common.recordsSavedOnDevice")}
          {"\n"}
          {t("common.reloadAndTry")}
        </p>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="sketch-btn sketch-btn-primary w-full py-3.5 text-sm font-bold"
          >
            {t("common.tryAgain")}
          </button>
          <Link
            href={HOME_PATH}
            className="sketch-btn w-full py-3.5 text-sm font-semibold text-center"
          >
            {t("common.backToHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}
