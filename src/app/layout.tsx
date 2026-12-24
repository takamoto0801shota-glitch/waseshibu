import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Noto_Sans_JP, Space_Grotesk } from "next/font/google";
import Script from "next/script";
import { Suspense } from "react";
import { AccountAvatar } from "@/components/AccountAvatar";
import { AppRouteGuard } from "@/components/AppRouteGuard";
import { AuthProvider } from "@/components/AuthProvider";
import { ClientBootRecovery } from "@/components/ClientBootRecovery";
import { HomeBackButton } from "@/components/HomeBackButton";
import { AppMenuHost } from "@/components/AppMenuHost";
import { LocaleToggleButtonHost } from "@/components/LocaleToggleButtonHost";
import { LocaleProvider } from "@/components/LocaleProvider";
import { NavigationBusyHost } from "@/components/NavigationBusyHost";
import { V4FeedbackHost } from "@/components/feedback/V4FeedbackHost";
import { CapNativeHost } from "@/components/CapNativeHost";
import { NotificationHost } from "@/components/NotificationHost";
import { SessionTimerHost } from "@/components/SessionTimerHost";
import { DockLayoutProbeHost } from "@/components/DockLayoutProbeHost";
import { LayoutDebugHost } from "@/components/LayoutDebugHost";
import { ViewportAppHeight } from "@/components/ViewportAppHeight";
import { ViewportRootFont } from "@/components/ViewportRootFont";
import { getEarlyBootRecoveryScript } from "@/lib/earlyBootRecoveryScript";
import { getEarlyViewportHeightScript } from "@/lib/earlyViewportHeightScript";
import { getSupabaseConfig } from "@/lib/supabase/env";
import "./globals.css";

const notoSansJp = Noto_Sans_JP({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-noto-sans-jp",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AstroFocus",
  description: "逃げたい自分を受け止めてくれる、勉強の意思決定OS",
  applicationName: "AstroFocus",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "AstroFocus",
  },
  other: {
    "theme-color": "#0a1424",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0a1424",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { url, anonKey } = getSupabaseConfig();
  const cookieStore = await cookies();
  const initialGuest = cookieStore.get("astrofocus_guest")?.value === "1";
  const initialLocale =
    cookieStore.get("astrofocus_locale")?.value === "en" ? "en" : "ja";

  return (
    <html
      lang={initialLocale}
      className={`${notoSansJp.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning
    >
      <body className={notoSansJp.className} suppressHydrationWarning>
        <Script
          id="af-early-boot-recovery"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: getEarlyBootRecoveryScript() }}
        />
        <Script
          id="af-early-viewport-height"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: getEarlyViewportHeightScript() }}
        />
        <ViewportRootFont />
        <ViewportAppHeight />
        <LocaleProvider initialLocale={initialLocale}>
          <ClientBootRecovery />
          <AuthProvider
            supabaseUrl={url}
            supabaseAnonKey={anonKey}
            initialGuest={initialGuest}
          >
            <V4FeedbackHost />
            <SessionTimerHost />
            <NotificationHost />
            <CapNativeHost />
            <DockLayoutProbeHost />
            <LayoutDebugHost />
            <Suspense fallback={null}>
              <AccountAvatar />
              <HomeBackButton />
              <AppMenuHost />
              <LocaleToggleButtonHost />
              <NavigationBusyHost />
              <AppRouteGuard>{children}</AppRouteGuard>
            </Suspense>
          </AuthProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
