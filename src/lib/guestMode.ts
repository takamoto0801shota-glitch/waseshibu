const GUEST_SESSION_KEY = "astrofocus_guest_mode";
const GUEST_COOKIE = "astrofocus_guest";

/** ログインなし利用中か（このタブ内。永続保存はしない） */
export function isGuestModeActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (sessionStorage.getItem(GUEST_SESSION_KEY) === "1") return true;
  } catch {
    /* private mode */
  }
  return document.cookie.split(";").some((c) => c.trim() === `${GUEST_COOKIE}=1`);
}

export function enableGuestMode(): void {
  try {
    sessionStorage.setItem(GUEST_SESSION_KEY, "1");
  } catch {
    /* private mode */
  }
  document.cookie = `${GUEST_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
}

export function clearGuestMode(): void {
  try {
    sessionStorage.removeItem(GUEST_SESSION_KEY);
  } catch {
    /* private mode */
  }
  document.cookie = `${GUEST_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}

/** クラウド・localStorage へ書き込むべきか */
export function shouldPersistAppData(): boolean {
  return !isGuestModeActive();
}
