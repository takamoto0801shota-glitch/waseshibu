"use client";

import { useEffect } from "react";
import { useAppRouter } from "@/hooks/useAppRouter";
import { allowIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { HOME_PATH } from "@/lib/onboardingGate";

/**
 * /book-next は廃止。旧リンクはホームへ逃がす（Push 到達経路は触らない）。
 */
export default function BookNextPage() {
  const router = useAppRouter();

  useEffect(() => {
    allowIntentionalHomeNavigation();
    router.replace(HOME_PATH);
  }, [router]);

  return (
    <div className="app-screen-shell app-screen-shell--center cosmos-navy-bg" />
  );
}
