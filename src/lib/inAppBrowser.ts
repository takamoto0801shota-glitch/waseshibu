/** LINE・SNS 等のアプリ内ブラウザ（Google OAuth 非対応）を検出 */
export function detectInAppBrowser(): {
  isInApp: boolean;
  appName: string | null;
} {
  if (typeof navigator === "undefined") {
    return { isInApp: false, appName: null };
  }

  const ua = navigator.userAgent.toLowerCase();

  if (ua.includes("line/")) {
    return { isInApp: true, appName: "LINE" };
  }
  if (ua.includes("fban") || ua.includes("fbav") || ua.includes("fb_iab")) {
    return { isInApp: true, appName: "Facebook" };
  }
  if (ua.includes("instagram")) {
    return { isInApp: true, appName: "Instagram" };
  }
  if (ua.includes("twitter") || ua.includes(" x/")) {
    return { isInApp: true, appName: "X" };
  }
  if (ua.includes("micromessenger")) {
    return { isInApp: true, appName: "WeChat" };
  }
  if (ua.includes("tiktok")) {
    return { isInApp: true, appName: "TikTok" };
  }

  return { isInApp: false, appName: null };
}

export function copyCurrentUrl(): Promise<boolean> {
  const url = window.location.href;
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(url).then(
      () => true,
      () => fallbackCopy(url)
    );
  }
  return Promise.resolve(fallbackCopy(url));
}

function fallbackCopy(text: string): boolean {
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
