"use client";

import { usePathname } from "next/navigation";
import { LocaleToggleButton } from "@/components/LocaleToggleButton";
import { ONBOARDING_PATH } from "@/lib/onboardingGate";

const VISIBLE_PATHS = ["/login", ONBOARDING_PATH, "/setup-push"];

/** ログイン・初期設定中は右上に言語切替を常時表示 */
export function LocaleToggleButtonHost() {
  const pathname = usePathname();
  const visible = VISIBLE_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  if (!visible) return null;
  return <LocaleToggleButton fixed />;
}
