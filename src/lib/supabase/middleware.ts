import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { HOME_PATH } from "@/lib/onboardingGate";
import { getSupabaseConfig } from "./env";

const PUBLIC_PATHS = ["/login", "/auth/callback"];
/** Cron 専用。ログイン不要（route 側で CRON_SECRET を検証） */
const CRON_PATH_PREFIX = "/api/push/dispatch";
/** VAPID 公開鍵は秘密ではない。未ログインでも購読準備できるようにする */
const PUBLIC_API_PATHS = [
  "/api/push/vapid-public-key",
  /** 一時的な free-time Push 診断（auth 失敗で観測が欠けないように公開） */
  "/api/push/debug-beacon",
];
const GUEST_COOKIE = "astrofocus_guest";

function isGuestRequest(request: NextRequest): boolean {
  return request.cookies.get(GUEST_COOKIE)?.value === "1";
}

function isCronPath(pathname: string): boolean {
  return (
    pathname === CRON_PATH_PREFIX ||
    pathname.startsWith(`${CRON_PATH_PREFIX}/`)
  );
}

function isPublicApiPath(pathname: string): boolean {
  return PUBLIC_API_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

function isApiPath(pathname: string): boolean {
  return pathname.startsWith("/api/");
}

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Cron は認証・Supabase セッション処理の前に通す（/login へ絶対に飛ばさない）
  if (isCronPath(pathname)) {
    return NextResponse.next({ request });
  }

  const isPublic =
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) || isPublicApiPath(pathname);

  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    if (!isPublic) {
      // API は HTML /login へ 307 せず、route 側で JSON エラーを返せるようにする
      if (isApiPath(pathname)) {
        return NextResponse.next({ request });
      }
      // ゲストは Supabase なしでもアプリ本体へ入れる
      if (isGuestRequest(request)) {
        return NextResponse.next({ request });
      }
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/login";
      redirectUrl.searchParams.set("error", "config");
      return NextResponse.redirect(redirectUrl);
    }
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  await supabase.auth.getSession();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isGuest = isGuestRequest(request);

  if (!user && !isPublic && !isGuest) {
    // API を /login へ 307 すると fetch が失敗を検知しにくい（Push 購読失敗の温床）
    if (isApiPath(pathname)) {
      return NextResponse.next({ request });
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    return NextResponse.redirect(redirectUrl);
  }

  if (user && pathname === "/login") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = HOME_PATH;
    return NextResponse.redirect(redirectUrl);
  }

  if ((user || isGuest) && pathname === "/") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = HOME_PATH;
    return NextResponse.redirect(redirectUrl);
  }

  return supabaseResponse;
}
