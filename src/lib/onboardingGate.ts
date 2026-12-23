import { hasValidAge } from "@/lib/age";
import { GRADE_OPTIONS, normalizeGrade } from "@/lib/grades";
import type { CloudAppState, SubjectConfig, UserProfile } from "@/lib/types";

const SESSION_KEY = "astrofocus_onboarding_done_uid";
const LOCK_PREFIX = "astrofocus_setup_locked_v1_";
const BACKUP_PREFIX = "astrofocus_state_backup_v1_";
const PROFILE_PREFIX = "astrofocus_profile_backup_v1_";

export interface LocalProfileBackup {
  profile: UserProfile;
  setupLockedAt: string | null;
  todayMinutes: number;
  todaySubjectIds: string[];
  savedAt: number;
}

export const HOME_PATH = "/home";
export const ONBOARDING_PATH = "/onboarding";
export const SETUP_PUSH_PATH = "/setup-push";
export const BIG_BANG_PATH = "/big-bang";

const PUSH_PROMPT_PREFIX = "astrofocus_push_prompt_seen_v1_";

/** 登録直後の通知案内を一度見た／スキップしたか */
export function hasSeenPushPrompt(uid: string): boolean {
  try {
    return localStorage.getItem(`${PUSH_PROMPT_PREFIX}${uid}`) === "1";
  } catch {
    return false;
  }
}

export function markPushPromptSeen(uid: string): void {
  try {
    localStorage.setItem(`${PUSH_PROMPT_PREFIX}${uid}`, "1");
  } catch {
    /* private mode 等 */
  }
}

/**
 * 初期設定完了直後の遷移先。
 * Big Bang 紹介は廃止。通知案内のあとはホームへ。
 */
export function resolvePostSetupPath(_state?: {
  cosmos?: { bigBangSeenAt?: string | null };
}): typeof HOME_PATH {
  return HOME_PATH;
}
/** 年齢が入力済みか */
export function hasValidAgeForProfile(profile: UserProfile): boolean {
  return hasValidAge(profile.age);
}

/** 学年が選択済みか（旧データ互換） */
export function hasValidGrade(grade: string): boolean {
  const normalized = normalizeGrade(grade);
  return (GRADE_OPTIONS as readonly string[]).includes(normalized);
}

/** 科目が1つ以上あるか（例: 数学） */
export function hasValidSubjects(subjects: SubjectConfig[]): boolean {
  return subjects.some((s) => s.name.trim() !== "");
}

/**
 * 初期設定が完了しているか（ルーティング判定用）。
 * 年齢（または旧学年）と科目の両方が必要。
 */
export function hasSetupInfo(profile: UserProfile): boolean {
  const hasIdentity =
    hasValidAge(profile.age) || hasValidGrade(profile.grade);
  return hasIdentity && hasValidSubjects(profile.subjects);
}

/** ホーム到着後に初期設定画面へ誘導すべきか */
export function needsInitialSetup(profile: UserProfile): boolean {
  return !hasSetupInfo(profile);
}

/** ログイン直後・コールバック後の遷移先 */
export function resolvePostAuthPath(
  uid: string,
  profile: UserProfile,
  _state?: { cosmos?: { bigBangSeenAt?: string | null } }
): typeof HOME_PATH | typeof ONBOARDING_PATH | typeof SETUP_PUSH_PATH {
  if (hasSetupInfo(profile)) return HOME_PATH;
  // 初期設定より先に Web Push（ホーム追加）案内
  if (!hasSeenPushPrompt(uid)) return SETUP_PUSH_PATH;
  return ONBOARDING_PATH;
}

/** 初期設定未完了時、いま開いてよい画面以外から戻す先 */
export function resolvePreSetupPath(
  uid: string
): typeof SETUP_PUSH_PATH | typeof ONBOARDING_PATH {
  if (!hasSeenPushPrompt(uid)) return SETUP_PUSH_PATH;
  return ONBOARDING_PATH;
}

/** 端末内に学年・科目の復旧手がかりがあるか */
export function hasAnyLocalSetupEvidence(uid: string): boolean {
  if (isSetupLockedForUser(uid)) return true;
  if (loadLocalProfileBackup(uid)) return true;
  const backup = loadLocalStateBackup(uid);
  return !!(backup && hasSetupInfo(backup.profile));
}

/** プロフィールから初期設定完了を推論（学年・科目が揃っている場合のみ） */
export function inferOnboardingComplete(profile: UserProfile): boolean {
  return hasSetupInfo(profile);
}

/** クラウド状態から初期設定がロック済みか */
export function isCloudSetupLocked(state: CloudAppState): boolean {
  if (!hasSetupInfo(state.profile)) return false;
  return !!state.setupLockedAt || state.profile.onboardingComplete;
}

/** localStorage に永久ロック済みか（プロフィール読込前でも判定可能） */
export function isSetupLockedForUser(uid: string): boolean {
  try {
    return localStorage.getItem(`${LOCK_PREFIX}${uid}`) === "1";
  } catch {
    return false;
  }
}

export function isOnboardingDone(
  profile: UserProfile,
  uid?: string | null,
  setupLockedAt?: string | null
): boolean {
  if (setupLockedAt) return true;
  if (inferOnboardingComplete(profile)) return true;
  if (uid && isSetupLockedForUser(uid)) return true;
  if (uid && isOnboardingCached(uid)) return true;
  return false;
}

/** 初期設定完了を永久ロック（ブラウザ再起動・再検索後も維持） */
export function lockSetupPermanently(uid: string): void {
  try {
    localStorage.setItem(`${LOCK_PREFIX}${uid}`, "1");
    sessionStorage.setItem(SESSION_KEY, uid);
  } catch {
    /* private mode 等 */
  }
}

export function markOnboardingCached(uid: string): void {
  lockSetupPermanently(uid);
}

export function isOnboardingCached(uid: string): boolean {
  if (isSetupLockedForUser(uid)) return true;
  try {
    return sessionStorage.getItem(SESSION_KEY) === uid;
  } catch {
    return false;
  }
}

/** 直近ログインユーザー（localStorage バックアップ復元用） */
export function getCachedAuthUid(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

/** sessionStorage に uid が無いとき、localStorage のバックアップから復元用 uid を探す */
export function findAnyLocalBackupUid(): string | null {
  try {
    let newestUid: string | null = null;
    let newestTs = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(BACKUP_PREFIX)) continue;
      const uid = key.slice(BACKUP_PREFIX.length);
      const backup = loadLocalStateBackup(uid);
      if (!backup) continue;
      const hasSession = !!(backup.plan || backup.currentBlock);
      const hasProfile = hasSetupInfo(backup.profile);
      if (!hasSession && !hasProfile) continue;
      const ts =
        (backup as CloudAppState & { sessionSavedAt?: number }).sessionSavedAt ??
        loadLocalProfileBackup(uid)?.savedAt ??
        0;
      if (ts >= newestTs) {
        newestTs = ts;
        newestUid = uid;
      }
    }
    if (newestUid) return newestUid;

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PROFILE_PREFIX)) continue;
      const uid = key.slice(PROFILE_PREFIX.length);
      const profileBackup = loadLocalProfileBackup(uid);
      if (!profileBackup) continue;
      if (profileBackup.savedAt >= newestTs) {
        newestTs = profileBackup.savedAt;
        newestUid = uid;
      }
    }
    return newestUid;
  } catch {
    return null;
  }
}

/** 設定ロック済み uid をバックアップ探索に使う */
export function findLockedSetupUid(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(LOCK_PREFIX)) continue;
      if (localStorage.getItem(key) !== "1") continue;
      return key.slice(LOCK_PREFIX.length);
    }
    return null;
  } catch {
    return null;
  }
}

/** 認証済みまたは sessionStorage に記録された uid のみ（任意ユーザーの推測なし） */
export function resolveKnownAuthUid(uid?: string | null): string | null {
  return uid ?? getCachedAuthUid();
}

export function resolveBootstrapUid(uid?: string | null): string | null {
  return (
    resolveKnownAuthUid(uid) ??
    findAnyLocalBackupUid() ??
    findLockedSetupUid()
  );
}

/** マイページ「初回設定をやり直す」時のみ呼ぶ */
export function clearSetupLock(uid: string): void {
  try {
    localStorage.removeItem(`${LOCK_PREFIX}${uid}`);
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(`${BACKUP_PREFIX}${uid}`);
    localStorage.removeItem(`${PROFILE_PREFIX}${uid}`);
  } catch {
    /* noop */
  }
}

export function clearOnboardingCache(): void {
  /* signOut 時: uid 不明なので全ロック・バックアップを掃除しない（per-uid で clearSetupLock を使う） */
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* noop */
  }
}

/** 学年・科目だけを別キーに保存（セッション復元で消えない） */
export function saveLocalProfileBackup(uid: string, state: CloudAppState): void {
  if (!hasSetupInfo(state.profile) && !state.setupLockedAt) return;
  try {
    const payload: LocalProfileBackup = {
      profile: state.profile,
      setupLockedAt: state.setupLockedAt ?? null,
      todayMinutes: state.todayMinutes,
      todaySubjectIds: state.todaySubjectIds ?? [],
      savedAt: Date.now(),
    };
    localStorage.setItem(`${PROFILE_PREFIX}${uid}`, JSON.stringify(payload));
    if (isCloudSetupLocked(enforceSetupLockFromState(state))) {
      lockSetupPermanently(uid);
    }
  } catch {
    /* quota 等 */
  }
}

function enforceSetupLockFromState(state: CloudAppState): CloudAppState {
  if (!hasSetupInfo(state.profile) && !state.setupLockedAt) return state;
  return {
    ...state,
    setupLockedAt: state.setupLockedAt ?? new Date().toISOString(),
    profile: { ...state.profile, onboardingComplete: true },
  };
}

export function loadLocalProfileBackup(uid: string): LocalProfileBackup | null {
  try {
    const raw = localStorage.getItem(`${PROFILE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalProfileBackup;
    if (!parsed?.profile || !hasSetupInfo(parsed.profile)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** 空プロフィールで既存の学年・科目を上書きしない */
function mergeProfileIntoState(
  uid: string,
  state: CloudAppState
): CloudAppState {
  const profileBackup = loadLocalProfileBackup(uid);
  const existing = loadLocalStateBackup(uid);

  let merged = { ...state };

  if (
    profileBackup &&
    hasSetupInfo(profileBackup.profile) &&
    !hasSetupInfo(merged.profile)
  ) {
    merged = {
      ...merged,
      profile: profileBackup.profile,
      setupLockedAt: profileBackup.setupLockedAt ?? merged.setupLockedAt,
      todayMinutes: profileBackup.todayMinutes ?? merged.todayMinutes,
      todaySubjectIds:
        profileBackup.todaySubjectIds.length > 0
          ? profileBackup.todaySubjectIds
          : merged.todaySubjectIds,
    };
  } else if (
    existing &&
    hasSetupInfo(existing.profile) &&
    !hasSetupInfo(merged.profile)
  ) {
    merged = {
      ...merged,
      profile: existing.profile,
      setupLockedAt: existing.setupLockedAt ?? merged.setupLockedAt,
    };
  } else if (
    existing &&
    hasSetupInfo(existing.profile) &&
    hasSetupInfo(merged.profile) &&
    isSetupLockedForUser(uid)
  ) {
    merged = {
      ...merged,
      profile: mergeLockedProfile(existing.profile, merged.profile),
      setupLockedAt: existing.setupLockedAt ?? merged.setupLockedAt,
    };
  }

  return merged;
}

export function saveLocalStateBackup(uid: string, state: CloudAppState): void {
  try {
    const merged = mergeProfileIntoState(uid, state);
    localStorage.setItem(`${BACKUP_PREFIX}${uid}`, JSON.stringify(merged));
    if (hasSetupInfo(merged.profile) || merged.setupLockedAt) {
      saveLocalProfileBackup(uid, merged);
    }
    // 宇宙・記録を専用キーへ二重保存（空クラウド上書き対策）
    if (merged.cosmos) {
      void import("@/lib/cosmos/archive").then(({ archiveCosmosProgress }) => {
        archiveCosmosProgress(uid, merged.cosmos);
      });
    }
    void import("@/lib/dailyRecordsArchive").then(({ archiveDailyRecords }) => {
      archiveDailyRecords(uid, merged.dailyRecords);
    });
    void import("@/lib/studyStartsArchive").then(({ archiveStudyStarts }) => {
      archiveStudyStarts(uid, merged.studyStarts);
    });
  } catch {
    /* quota 等 */
  }
}

export function loadLocalStateBackup(uid: string): CloudAppState | null {
  try {
    const raw = localStorage.getItem(`${BACKUP_PREFIX}${uid}`);
    if (!raw) return null;
    return sanitizeCloudBackup(JSON.parse(raw) as CloudAppState);
  } catch {
    return null;
  }
}

function sanitizeCloudBackup(state: CloudAppState): CloudAppState {
  if (!state.plan) return state;
  return {
    ...state,
    plan: {
      ...state.plan,
      log: Array.isArray(state.plan.log) ? state.plan.log : [],
      roadmapSteps: Array.isArray(state.plan.roadmapSteps)
        ? state.plan.roadmapSteps
        : undefined,
    },
  };
}

/** ロック済みユーザーのプロフィールを空データで上書きしない */
export function mergeLockedProfile(
  prev: UserProfile | undefined,
  next: UserProfile
): UserProfile {
  if (!prev) return { ...next, onboardingComplete: true };
  const locked = inferOnboardingComplete(prev) || prev.onboardingComplete;
  if (!locked) return next;

  return {
    ...prev,
    ...next,
    grade: next.grade || prev.grade,
    age: next.age ?? prev.age,
    subjects: next.subjects.length > 0 ? next.subjects : prev.subjects,
    desires: next.desires.length > 0 ? next.desires : prev.desires,
    courseTrack: next.courseTrack || prev.courseTrack,
    onboardingComplete: true,
  };
}

/** プロフィール更新時に onboardingComplete の誤リセットを防ぐ */
export function withStableProfile(
  current: UserProfile,
  patch: Partial<UserProfile>,
  options?: { allowOnboardingReset?: boolean }
): UserProfile {
  const next = { ...current, ...patch };
  if (options?.allowOnboardingReset) return next;
  if (
    current.onboardingComplete ||
    inferOnboardingComplete(current) ||
    inferOnboardingComplete(next)
  ) {
    next.onboardingComplete = true;
  }
  return next;
}

/** ガード対象のメイン画面パス */
export const MAIN_APP_PATHS = [
  HOME_PATH,
  "/break",
  "/book-next",
  "/study",
  "/cosmos",
  "/records",
  "/mypage",
  "/menu",
  "/session",
  "/complete",
] as const;

export function isMainAppPath(pathname: string): boolean {
  return MAIN_APP_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}
