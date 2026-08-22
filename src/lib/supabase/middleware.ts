import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { HOME_PATH } from "@/lib/onboardingGate";
import { getSupabaseConfig } from "./env";

const PUBLIC_PATHS = ["/login", "/auth/callback"];
/** Cron 専用。ログイン不要（route 側で CRON_SECRET を検証） */
const CRON_PATH_PREFIX = "/api/push/dispatch";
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

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Cron は認証・Supabase セッション処理の前に通す（/login へ絶対に飛ばさない）
  if (isCronPath(pathname)) {
    return NextResponse.next({ request });
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    if (!isPublic) {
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
