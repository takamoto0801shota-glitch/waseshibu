import { SupabaseClient, User } from "@supabase/supabase-js";
import { filterSubjects } from "@/lib/exclusions";
import {
  hasSetupInfo,
  inferOnboardingComplete,
  isCloudSetupLocked,
  mergeLockedProfile,
} from "@/lib/onboardingGate";
import { normalizeAge } from "@/lib/age";
import { normalizeGrade } from "@/lib/grades";
import { resolveSubjectId } from "@/lib/i18n/catalog";
import { isCanonicalSubjectId } from "@/lib/subjectCatalog";
import { normalizeCosmosProgress } from "@/lib/cosmos/progress";
import { normalizeStudyCompletionReward } from "@/lib/cosmos/studyCompletionReward";
import { defaultCosmosProgress } from "@/lib/cosmos/types";
import {
  mergeCosmosProgressPreferMax,
  mergeDailyRecordsPreferMax,
} from "@/lib/progressPersist";
import { emptyAfterTaskRows } from "@/lib/breakAfterTasks";
import {
  normalizeStudyPickupReservation,
  normalizeStudyPickupTasks,
} from "@/lib/studyPickup";
import {
  mergeSessionReflectionsPreferNewest,
  normalizeSessionReflections,
} from "@/lib/sessionReflection";
import {
  mergeStudyStartsById,
  normalizeStudyStarts,
} from "@/lib/studyStarts";
import {
  mergeStudyBookingMemoryPreferNewest,
  normalizeStudyBookingMemory,
} from "@/lib/studyBookingMemory";
import { normalizeOpenEndedPlan } from "@/lib/openEndedPlan";
import { normalizeDailyPlan } from "@/lib/planGenerator";
import { normalizeMode, optimizeRhythmForBudget } from "@/lib/rhythmCoach";
import { sanitizeSubjects } from "@/lib/subjectUtils";
import { applyStudyTensionToPlan } from "@/lib/studyTension";
import {
  AuthUser,
  CloudAppState,
  StudyTension,
  SubjectConfig,
  UserProfile,
} from "@/lib/types";

export function defaultProfile(): UserProfile {
  return {
    age: null,
    grade: "",
    courseTrack: "arts",
    desires: [],
    subjects: [],
    testDate: "",
    mode: "self_study",
    onboardingComplete: false,
  };
}

export function defaultCloudState(): CloudAppState {
  return {
    setupLockedAt: null,
    profile: defaultProfile(),
    todayMinutes: 0,
    userSelectedTodayTotalMinutes: 0,
    todayRewardMinutes: 0,
    todayStudyTension: null,
    todaySubjectIds: [],
    plan: null,
    dailyRecords: [],
    studyStarts: [],
    sessionReflections: [],
    studyBookingMemory: null,
    currentBlock: null,
    sessionPhase: null,
    remainingSeconds: 0,
    isRunning: false,
    timerEndsAt: null,
    cosmos: defaultCosmosProgress(),
  };
}

export function authUserFromSupabase(user: User): AuthUser {
  const meta = user.user_metadata ?? {};
  return {
    uid: user.id,
    email: user.email ?? "",
    displayName:
      meta.full_name ?? meta.name ?? user.email?.split("@")[0] ?? "ユーザー",
    photoURL: meta.avatar_url ?? meta.picture ?? null,
  };
}

/** 初期設定完了を永久ロック状態に正規化 */
export function enforceSetupLock(state: CloudAppState): CloudAppState {
  const normalized = normalizeCloudState(state);
  if (!isCloudSetupLocked(normalized)) return normalized;

  return {
    ...normalized,
    setupLockedAt: normalized.setupLockedAt ?? new Date().toISOString(),
    profile: { ...normalized.profile, onboardingComplete: true },
  };
}

function normalizeSubjectConfig(item: SubjectConfig): SubjectConfig {
  const resolved = resolveSubjectId(item.name);
  const name = isCanonicalSubjectId(resolved) ? resolved : item.name.trim();
  const id =
    isCanonicalSubjectId(resolved) && !item.id.startsWith("legacy-")
      ? `cat-${resolved}`
      : item.id;
  return { ...item, id, name };
}

function normalizeSubjects(rawSubjects: unknown): SubjectConfig[] {
  if (!Array.isArray(rawSubjects)) return [];
  return rawSubjects
    .map((item) => {
      if (typeof item === "string") {
        const name = item.trim();
        const resolved = resolveSubjectId(name);
        const canonical = isCanonicalSubjectId(resolved) ? resolved : name;
        return {
          id: isCanonicalSubjectId(resolved)
            ? `cat-${resolved}`
            : `legacy-${name}`,
          name: canonical,
          units: [],
          strength: "normal" as const,
        };
      }
      if (item && typeof item === "object" && "name" in item) {
        return normalizeSubjectConfig(item as SubjectConfig);
      }
      return null;
    })
    .filter((s): s is SubjectConfig => !!s && s.name.trim() !== "");
}

export function normalizeCloudState(raw: CloudAppState): CloudAppState {
  const profile = {
    ...defaultProfile(),
    ...raw.profile,
    subjects: normalizeSubjects(raw.profile?.subjects),
  };
  profile.grade = normalizeGrade(profile.grade);
  profile.age = normalizeAge(profile.age);
  profile.mode = normalizeMode(profile.mode);
  if (!profile.courseTrack) profile.courseTrack = "arts";
  profile.desires = profile.desires ?? [];
  profile.subjects = filterSubjects(sanitizeSubjects(profile.subjects ?? []));
  if (raw.setupLockedAt || inferOnboardingComplete(profile)) {
    profile.onboardingComplete = true;
  } else {
    profile.onboardingComplete = inferOnboardingComplete(profile);
  }
  const validIds = new Set(profile.subjects.map((s) => s.id));
  const todaySubjectIds = (raw.todaySubjectIds ?? []).filter((id) =>
    validIds.has(id)
  );
  let plan = raw.plan ?? null;
  if (plan && "blocks" in (plan as object)) plan = null;

  const todayStudyTension =
    (raw as CloudAppState & { todayStudyTension?: StudyTension | null })
      .todayStudyTension ?? null;

  if (plan && todayStudyTension) {
    plan = applyStudyTensionToPlan(plan, todayStudyTension);
    if (plan.openEnded) {
      if (plan.studyTension == null) {
        plan = { ...plan, studyTension: todayStudyTension };
      }
      plan = normalizeOpenEndedPlan(plan);
    }
  }
  const inSession =
    !!raw.currentBlock ||
    !!raw.isStudying ||
    !!raw.freeTimeAwaitingContinue ||
    (plan?.log?.length ?? 0) > 0 ||
    (plan?.studyDoneMinutes ?? 0) > 0 ||
    (plan?.rewardDoneMinutes ?? 0) > 0;

  if (plan) {
    if (inSession) {
      const mode = normalizeMode(plan.mode);
      plan = {
        ...plan,
        mode,
        rhythm:
          plan.rhythm ??
          optimizeRhythmForBudget(
            mode,
            plan.targetStudyMinutes,
            plan.targetRewardMinutes
          ),
      };
    } else {
      plan = normalizeDailyPlan(plan);
    }
  }

  const resolvedSubjectIds =
    plan?.todaySubjectIds?.length ? plan.todaySubjectIds : todaySubjectIds;

  return {
    setupLockedAt: raw.setupLockedAt ?? null,
    profile,
    todayMinutes: (() => {
      const legacy = raw as CloudAppState & { todayTotalMinutes?: number };
      const userSelected =
        raw.userSelectedTodayTotalMinutes ??
        raw.plan?.userSelectedTotalMinutes;
      if (userSelected != null && userSelected > 0) return userSelected;
      if (legacy.todayTotalMinutes != null) return legacy.todayTotalMinutes;
      const study = raw.todayMinutes ?? 0;
      if (raw.todayRewardMinutes != null && raw.todayRewardMinutes > 0) {
        return study + raw.todayRewardMinutes;
      }
      return study;
    })(),
    userSelectedTodayTotalMinutes: (() => {
      const userSelected =
        raw.userSelectedTodayTotalMinutes ??
        raw.plan?.userSelectedTotalMinutes;
      if (userSelected != null && userSelected > 0) return userSelected;
      const legacy = raw as CloudAppState & { todayTotalMinutes?: number };
      if (legacy.todayTotalMinutes != null) return legacy.todayTotalMinutes;
      const study = raw.todayMinutes ?? 0;
      if (raw.todayRewardMinutes != null && raw.todayRewardMinutes > 0) {
        return study + raw.todayRewardMinutes;
      }
      return study;
    })(),
    todayRewardMinutes: 0,
    todayStudyTension,
    todaySubjectIds: resolvedSubjectIds,
    subjectsDeferred: raw.subjectsDeferred ?? plan?.subjectsDeferred ?? false,
    plan: plan
      ? {
          ...plan,
          todaySubjectIds: resolvedSubjectIds,
          subjectsDeferred:
            raw.subjectsDeferred ?? plan.subjectsDeferred ?? false,
        }
      : null,
    dailyRecords: raw.dailyRecords ?? [],
    studyStarts: normalizeStudyStarts(raw.studyStarts),
    sessionReflections: normalizeSessionReflections(raw.sessionReflections),
    studyBookingMemory: normalizeStudyBookingMemory(raw.studyBookingMemory),
    currentBlock: raw.currentBlock ?? null,
    sessionPhase: raw.sessionPhase ?? null,
    remainingSeconds: raw.remainingSeconds ?? 0,
    isRunning: raw.isRunning ?? false,
    timerEndsAt: raw.timerEndsAt ?? null,
    routeExtensionSession: raw.routeExtensionSession ?? false,
    isStudying: raw.isStudying ?? false,
    studyingStartedAt: raw.studyingStartedAt ?? null,
    studyingElapsedSeconds: raw.studyingElapsedSeconds ?? 0,
    studyTimingMode: raw.studyTimingMode ?? null,
    studyTimerDurationMinutes: raw.studyTimerDurationMinutes ?? null,
    studyTimerRemainingSeconds: raw.studyTimerRemainingSeconds ?? null,
    studyTimerEndsAt: raw.studyTimerEndsAt ?? null,
    studyTimerEnded: raw.studyTimerEnded ?? false,
    restFirstPath: raw.restFirstPath ?? false,
    restFirstSpecialFreeTimeOnly: raw.restFirstSpecialFreeTimeOnly ?? false,
    freeTimeAwaitingContinue: raw.freeTimeAwaitingContinue ?? false,
    freeTimeCompletedMinutes: raw.freeTimeCompletedMinutes ?? 0,
    freeTimeContinueMode: raw.freeTimeContinueMode ?? null,
    restFirstExtensionActive: raw.restFirstExtensionActive ?? false,
    freeTimeExtensionCount: raw.freeTimeExtensionCount ?? 0,
    cosmos: normalizeCosmosProgress(
      (raw as CloudAppState & { cosmos?: unknown }).cosmos
    ),
    pendingStudyCompletionReward: normalizeStudyCompletionReward(
      raw.pendingStudyCompletionReward
    ),
    studyPickup: normalizeStudyPickupReservation(raw.studyPickup),
    studyPickupTasks: normalizeStudyPickupTasks(
      raw.studyPickupTasks ?? emptyAfterTaskRows()
    ),
    studyPickupAwaitingContinue: raw.studyPickupAwaitingContinue ?? false,
    sessionSavedAt: raw.sessionSavedAt,
  };
}

export interface SaveUserDataOptions {
  /** マイページ「初回設定をやり直す」時のみ true */
  allowOnboardingReset?: boolean;
}

export interface SaveUserMeta {
  email: string;
  displayName: string;
  photoURL: string | null;
}

/** 空のプロフィールをクラウドへ書き込む必要があるか */
export function shouldPersistToCloud(state: CloudAppState): boolean {
  return !!state.setupLockedAt || hasSetupInfo(state.profile);
}

export async function ensureUserRow(
  supabase: SupabaseClient,
  user: User
): Promise<void> {
  const authUser = authUserFromSupabase(user);
  const { data } = await supabase
    .from("user_data")
    .select("uid")
    .eq("uid", authUser.uid)
    .maybeSingle();

  if (!data) {
    const { error } = await supabase.from("user_data").insert({
      uid: authUser.uid,
      email: authUser.email,
      display_name: authUser.displayName,
      photo_url: authUser.photoURL,
      app_state: defaultCloudState(),
    });
    if (error) throw new Error(error.message);
  } else {
    await supabase
      .from("user_data")
      .update({
        email: authUser.email,
        display_name: authUser.displayName,
        photo_url: authUser.photoURL,
      })
      .eq("uid", authUser.uid);
  }
}

export async function loadUserData(
  supabase: SupabaseClient,
  uid: string
): Promise<CloudAppState | null> {
  const { data, error } = await supabase
    .from("user_data")
    .select("app_state")
    .eq("uid", uid)
    .maybeSingle();

  if (error || !data) return null;
  const raw = data.app_state as CloudAppState | null | undefined;
  if (!raw || typeof raw !== "object") return null;
  return enforceSetupLock(raw);
}

export async function saveUserData(
  supabase: SupabaseClient,
  uid: string,
  state: CloudAppState,
  options?: SaveUserDataOptions,
  meta?: SaveUserMeta
): Promise<void> {
  const { data: existing } = await supabase
    .from("user_data")
    .select("app_state, email, display_name, photo_url")
    .eq("uid", uid)
    .maybeSingle();

  const prev = existing?.app_state as CloudAppState | undefined;
  const prevLocked = hasSetupInfo(prev?.profile ?? defaultProfile());

  let toSave = enforceSetupLock(normalizeCloudState(state));

  if (options?.allowOnboardingReset) {
    toSave = {
      ...defaultCloudState(),
      todayMinutes: toSave.todayMinutes,
      dailyRecords: toSave.dailyRecords,
      studyStarts: toSave.studyStarts,
      profile: defaultProfile(),
      setupLockedAt: null,
    };
  } else if (prevLocked) {
    toSave = enforceSetupLock({
      ...toSave,
      setupLockedAt: prev?.setupLockedAt ?? toSave.setupLockedAt,
      profile: mergeLockedProfile(prev?.profile, toSave.profile),
    });
  }

  // 浅いクライアント状態で既存の宇宙・記録を消さない（LWW 上書き対策）
  if (!options?.allowOnboardingReset && prev) {
    toSave = enforceSetupLock({
      ...toSave,
      cosmos: mergeCosmosProgressPreferMax(prev.cosmos, toSave.cosmos),
      dailyRecords: mergeDailyRecordsPreferMax(
        prev.dailyRecords,
        toSave.dailyRecords
      ),
      studyStarts: mergeStudyStartsById(prev.studyStarts, toSave.studyStarts),
      sessionReflections: mergeSessionReflectionsPreferNewest(
        prev.sessionReflections,
        toSave.sessionReflections
      ),
      studyBookingMemory: mergeStudyBookingMemoryPreferNewest(
        prev.studyBookingMemory,
        toSave.studyBookingMemory
      ),
    });
  }

  const row = {
    uid,
    email: meta?.email ?? existing?.email ?? "",
    display_name: meta?.displayName ?? existing?.display_name ?? "",
    photo_url: meta?.photoURL ?? existing?.photo_url ?? null,
    app_state: toSave,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from("user_data")
    .upsert(row, { onConflict: "uid" });

  if (error) throw new Error(error.message);
}

/** 保存後に学年・科目がクラウドに反映されたか確認 */
export async function verifySetupSaved(
  supabase: SupabaseClient,
  uid: string
): Promise<boolean> {
  const loaded = await loadUserData(supabase, uid);
  return !!loaded && hasSetupInfo(loaded.profile);
}
