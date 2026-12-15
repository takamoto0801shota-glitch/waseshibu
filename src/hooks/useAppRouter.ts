"use client";

import { useCallback, useMemo, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNavigationBusyStore } from "@/store/useNavigationBusyStore";

type AppRouter = ReturnType<typeof useRouter>;

function hrefPathname(href: string): string {
  try {
    return new URL(href, window.location.origin).pathname;
  } catch {
    return href.split("?")[0]?.split("#")[0] ?? href;
  }
}

/**
 * push / replace 時に必ずナビビジーを立てるルータ。
 * URL 変更のたびに中央スピナーが出る。
 */
export function useAppRouter(): AppRouter {
  const router = useRouter();
  const pathname = usePathname();
  const begin = useNavigationBusyStore((s) => s.begin);
  const [, startTransition] = useTransition();

  const push = useCallback(
    ((href, options) => {
      const next =
        typeof href === "string" ? hrefPathname(href) : String(href);
      // 同一パスへの二重遷移では pathname が変わらず end されない
      if (next !== pathname) begin("nav");
      startTransition(() => {
        router.push(href, options);
      });
    }) as AppRouter["push"],
    [router, begin, startTransition, pathname]
  );

  const replace = useCallback(
    ((href, options) => {
      const next =
        typeof href === "string" ? hrefPathname(href) : String(href);
      if (next !== pathname) begin("nav");
      startTransition(() => {
        router.replace(href, options);
      });
    }) as AppRouter["replace"],
    [router, begin, startTransition, pathname]
  );

  return useMemo(
    () => ({
      ...router,
      push,
      replace,
    }),
    [router, push, replace]
  );
}
