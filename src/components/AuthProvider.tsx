"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { translate } from "@/lib/i18n";
import { validateSupabaseConfig } from "@/lib/supabase/env";
import {
  clearOnboardingCache,
  getCachedAuthUid,
  hasAnyLocalSetupEvidence,
  hasSetupInfo,
  isCloudSetupLocked,
  isSetupLockedForUser,
  loadLocalProfileBackup,
  loadLocalStateBackup,
  lockSetupPermanently,
  saveLocalStateBackup,
} from "@/lib/onboardingGate";
import {
  clearGuestMode,
  enableGuestMode,
  isGuestModeActive,
  shouldPersistAppData,
} from "@/lib/guestMode";
import {
  authUserFromSupabase,
  defaultCloudState,
  defaultProfile,
  enforceSetupLock,
  shouldPersistToCloud,
  type SaveUserDataOptions,
} from "@/lib/userData";
import { fetchCloudWithRetry } from "@/lib/cloudFetch";
import { fetchUserDataFromApi } from "@/lib/userDataClient";
import { scheduleBackgroundCloudSync } from "@/lib/backgroundCloudSync";
import {
  setServerPushAllowed,
  syncServerPushAllowed,
} from "@/lib/push/serverPushAccess";
import { recoverSetupState } from "@/lib/recoverSetup";
import {
  mergeHydratedAppState,
  persistSessionSnapshot,
  pickCloudStateFromStore,
  pickLiveCloudState,
  restoreSetupFromLocal,
  tryRestoreSessionFromBackup,
} from "@/lib/sessionRestore";
import { bindSessionSnapshot } from "@/lib/sessionSnapshot";
import {
  applyLocalProfileBackup,
  applyLocalSessionBackup,
  canUnlockUiFromLocal,
  hasLocalSessionBackup,
  instantBootstrapFromLocalStorage,
} from "@/lib/sessionBootstrap";
import { persistProfileSnapshot } from "@/lib/setupPersistence";
import { applyCloudStateToStore } from "@/lib/storeHydrate";
import {
  saveUserDataViaApi,
  verifyApiSaveResponse,
} from "@/lib/userDataClient";
import { AuthUser, CloudAppState } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";

interface AuthContextValue {
  user: AuthUser | null;
  isGuest: boolean;
  loading: boolean;
  dataReady: boolean;
  hydrateComplete: boolean;
  configError: string | null;
  supabaseUrl: string;
  supabaseAnonKey: string;
  signInWithGoogle: () => Promise<string | null>;
  startGuestSession: () => void;
  signOut: () => Promise<void>;
  saveCloudState: (options?: SaveUserDataOptions) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: React.ReactNode;
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** サーバーがゲスト cookie を見たとき true。SSR と初回クライアント描画を揃える */
  initialGuest?: boolean;
}

export function AuthProvider({
  children,
  supabaseUrl,
  supabaseAnonKey,
  initialGuest = false,
}: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isGuest, setIsGuest] = useState(initialGuest);
  const [loading, setLoading] = useState(!initialGuest);
  const [dataReady, setDataReady] = useState(initialGuest);
  const [hydrateComplete, setHydrateComplete] = useState(initialGuest);
  const configError = validateSupabaseConfig(supabaseUrl, supabaseAnonKey);
  // 子の useEffect より先に門を合わせる。通知は effect に任せ、描画中の購読更新を避ける。
  if (typeof window !== "undefined") {
    syncServerPushAllowed(Boolean(user) && !isGuest);
  }
  const hydrated = useRef(false);
  const hydratedUid = useRef<string | null>(null);
  const hydratePromiseRef = useRef<Promise<void> | null>(null);
  const hydrateTargetUidRef = useRef<string | null>(null);
  const explicitSignOut = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const supabase = useMemo(
    () =>
      configError
        ? null
        : createClient(supabaseUrl, supabaseAnonKey),
    [supabaseUrl, supabaseAnonKey, configError]
  );

  const hydrateStore = useCallback((state: CloudAppState) => {
    applyCloudStateToStore(state);
  }, []);

  const persistLocal = useCallback((uid: string, state: CloudAppState) => {
    if (!shouldPersistAppData()) return;
    const locked = enforceSetupLock(state);
    saveLocalStateBackup(uid, locked);
    if (isCloudSetupLocked(locked)) {
      lockSetupPermanently(uid);
    }
  }, []);

  const syncToCloud = useCallback(
    async (state: CloudAppState, options?: SaveUserDataOptions) => {
      const locked = enforceSetupLock(state);
      const result = await saveUserDataViaApi(locked, options);
      if (!options?.allowOnboardingReset) {
        verifyApiSaveResponse(result, locked);
      }
      return locked;
    },
    []
  );

  const unlockUi = useCallback((uid: string) => {
    applyLocalProfileBackup(uid);
    applyLocalSessionBackup(uid);
    if (canUnlockUiFromLocal(uid)) {
      setDataReady(true);
    }
  }, []);

  const loadAndHydrate = useCallback(
    async (uid: string, _options?: { silent?: boolean }) => {
      const finishHydrate = () => {
        hydrated.current = true;
        hydratedUid.current = uid;
        setDataReady(true);
        setHydrateComplete(true);
        setLoading(false);
      };

      if (hydratePromiseRef.current) {
        const pendingUid = hydrateTargetUidRef.current;
        await hydratePromiseRef.current;
        if (pendingUid !== uid || hydratedUid.current !== uid) {
          return loadAndHydrate(uid, _options);
        }
        if (!hydrated.current) {
          finishHydrate();
        }
        return;
      }

      hydrateTargetUidRef.current = uid;

      const run = async () => {
        const isFirstLoad = !hydrated.current;
        const backup = loadLocalStateBackup(uid);
        const hasLocalSession = hasLocalSessionBackup(uid);
        restoreSetupFromLocal(uid, backup);
        const hasLocalProfile =
          !!loadLocalProfileBackup(uid) ||
          !!(backup && hasSetupInfo(backup.profile)) ||
          hasSetupInfo(pickCloudStateFromStore().profile);

        if (hasLocalSession) {
          applyLocalSessionBackup(uid);
        } else if (!hasSetupInfo(pickCloudStateFromStore().profile)) {
          restoreSetupFromLocal(uid, backup);
        }

        if (isFirstLoad && (hasLocalSession || hasLocalProfile)) {
          setDataReady(true);
        }

        try {
          if (!hasAnyLocalSetupEvidence(uid)) {
            let cloud: CloudAppState | null = null;
            try {
              cloud = await fetchCloudWithRetry(2, 200);
            } catch {
              cloud = null;
            }
            if (cloud) {
              const inMemory = enforceSetupLock(pickCloudStateFromStore());
              const locked = mergeHydratedAppState(cloud, backup, inMemory, uid);
              hydrateStore(locked);
              useAppStore.getState().syncTimerFromWallClock();
            } else if (
              !hasLocalSession &&
              !hasSetupInfo(pickCloudStateFromStore().profile)
            ) {
              hydrateStore(defaultCloudState());
            }
          } else {
            let cloud: CloudAppState | null = null;

            cloud = await fetchCloudWithRetry(2, 200);

            if (cloud && !hasSetupInfo(cloud.profile) && backup && hasSetupInfo(backup.profile)) {
              cloud = enforceSetupLock(backup);
            } else if (!cloud && backup) {
              cloud = enforceSetupLock(backup);
            }
            if (
              (!cloud || !hasSetupInfo(cloud.profile)) &&
              !hasLocalProfile &&
              !hasSetupInfo(pickCloudStateFromStore().profile)
            ) {
              const retry = await fetchCloudWithRetry(2, 300);
              if (retry && hasSetupInfo(retry.profile)) {
                cloud = retry;
              } else if (backup && hasSetupInfo(backup.profile)) {
                cloud = enforceSetupLock(backup);
              }
            }

            if (cloud) {
              const inMemory = enforceSetupLock(pickCloudStateFromStore());
              const locked = mergeHydratedAppState(cloud, backup, inMemory, uid);
              hydrateStore(locked);
              useAppStore.getState().syncTimerFromWallClock();
              if (hasSetupInfo(locked.profile) || isSetupLockedForUser(uid)) {
                persistLocal(uid, enforceSetupLock(pickCloudStateFromStore()));
              }
              scheduleBackgroundCloudSync(syncToCloud);
            } else {
              const recovered = await recoverSetupState(uid);
              if (!recovered) {
                if (hasLocalSession && backup) {
                  applyLocalSessionBackup(uid);
                } else if (restoreSetupFromLocal(uid, backup)) {
                  persistLocal(uid, enforceSetupLock(pickCloudStateFromStore()));
                } else if (
                  !hasSetupInfo(pickCloudStateFromStore().profile) &&
                  !isSetupLockedForUser(uid)
                ) {
                  hydrateStore(defaultCloudState());
                }
              }
            }
          }
        } catch {
          if (hasLocalSession && backup) {
            applyLocalSessionBackup(uid);
          } else if (restoreSetupFromLocal(uid, backup)) {
            persistLocal(uid, enforceSetupLock(pickCloudStateFromStore()));
          } else if (!hasSetupInfo(pickCloudStateFromStore().profile)) {
            hydrateStore(defaultCloudState());
          }
        } finally {
          finishHydrate();
        }
      };

      hydratePromiseRef.current = run().finally(() => {
        hydratePromiseRef.current = null;
      });
      await hydratePromiseRef.current;
    },
    [hydrateStore, persistLocal, syncToCloud]
  );

  const clearSaveTimer = useCallback(() => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
  }, []);

  const saveCloudState = useCallback(
    async (options?: SaveUserDataOptions) => {
      if (!user) {
        throw new Error(translate("auth.loginRequiredError"));
      }
      clearSaveTimer();
      const state = bindSessionSnapshot(pickCloudStateFromStore());
      await syncToCloud(state, options);
      const toPersist = options?.allowOnboardingReset
        ? {
            ...defaultCloudState(),
            todayMinutes: state.todayMinutes,
            dailyRecords: state.dailyRecords,
            studyStarts: state.studyStarts,
            profile: defaultProfile(),
            setupLockedAt: null,
          }
        : state;
      persistLocal(user.uid, enforceSetupLock(toPersist));
    },
    [user, persistLocal, clearSaveTimer, syncToCloud]
  );

  // Suspense 配下のハイドレーションより先に状態を変えない。
  // useLayoutEffect だとサーバーの読み込み画面とクライアント初回描画が食い違う。
  useEffect(() => {
    if (isGuestModeActive()) {
      setIsGuest(true);
      setLoading(false);
      setDataReady(true);
      setHydrateComplete(true);
      return;
    }
    const cachedUid = getCachedAuthUid();
    if (cachedUid) {
      instantBootstrapFromLocalStorage(cachedUid);
      if (canUnlockUiFromLocal(cachedUid)) {
        setDataReady(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      setDataReady(true);
      setHydrateComplete(true);
      return;
    }

    let mounted = true;

    const handleSession = async (
      event: string,
      session: { user: { id: string } } | null
    ) => {
      if (!mounted) return;

      if (session?.user) {
        clearGuestMode();
        setIsGuest(false);
        const authUser = authUserFromSupabase(
          session.user as import("@supabase/supabase-js").User
        );

        if (hydratedUid.current && hydratedUid.current !== authUser.uid) {
          useAppStore.getState().resetAll();
          hydrated.current = false;
          hydratedUid.current = null;
          setHydrateComplete(false);
          setDataReady(false);
          setLoading(true);
        }

        setUser(authUser);

        const alreadyHydratedForUser =
          hydrated.current && hydratedUid.current === authUser.uid;

        const shouldLoad =
          !alreadyHydratedForUser &&
          (event === "INITIAL_SESSION" || event === "SIGNED_IN");

        if (shouldLoad) {
          unlockUi(authUser.uid);
          void loadAndHydrate(authUser.uid);
        } else if (event === "TOKEN_REFRESHED") {
          applyLocalProfileBackup(authUser.uid);
          tryRestoreSessionFromBackup(authUser.uid);
          useAppStore.getState().syncTimerFromWallClock();
          persistSessionSnapshot(authUser.uid);
          unlockUi(authUser.uid);
        } else {
          unlockUi(authUser.uid);
          if (!hydrated.current) {
            void loadAndHydrate(authUser.uid);
          }
        }
      } else if (event === "SIGNED_OUT") {
        if (isGuestModeActive()) {
          setIsGuest(true);
          setUser(null);
          setLoading(false);
          setDataReady(true);
          setHydrateComplete(true);
          return;
        }
        if (explicitSignOut.current) {
          explicitSignOut.current = false;
          clearSaveTimer();
          clearOnboardingCache();
          setUser(null);
          hydrated.current = false;
          hydratedUid.current = null;
          useAppStore.getState().resetAll();
          setDataReady(true);
          setHydrateComplete(true);
          setLoading(false);
          return;
        }

        await new Promise((resolve) => setTimeout(resolve, 400));
        const { data: { session: stillThere } } =
          await supabase.auth.getSession();
        if (stillThere?.user) {
          applyLocalSessionBackup(stillThere.user.id);
          useAppStore.getState().syncTimerFromWallClock();
          return;
        }

        await new Promise((resolve) => setTimeout(resolve, 800));
        const { data: { session: retrySession } } =
          await supabase.auth.getSession();
        if (retrySession?.user) {
          applyLocalSessionBackup(retrySession.user.id);
          useAppStore.getState().syncTimerFromWallClock();
          return;
        }

        clearSaveTimer();
        clearOnboardingCache();
        setUser(null);
        hydrated.current = false;
        hydratedUid.current = null;
        setDataReady(false);
        setHydrateComplete(false);
        useAppStore.getState().resetAll();
        setDataReady(true);
        setHydrateComplete(true);
        setLoading(false);
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      void handleSession(event, session);
    });

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        clearGuestMode();
        setIsGuest(false);
        const authUser = authUserFromSupabase(
          session.user as import("@supabase/supabase-js").User
        );
        setUser(authUser);
        unlockUi(authUser.uid);
        if (!hydrated.current) {
          void loadAndHydrate(authUser.uid);
        }
      } else if (isGuestModeActive()) {
        setIsGuest(true);
        setLoading(false);
        setDataReady(true);
        setHydrateComplete(true);
      } else {
        setLoading(false);
        setDataReady(true);
        setHydrateComplete(true);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      clearSaveTimer();
    };
  }, [supabase, loadAndHydrate, clearSaveTimer, unlockUi]);

  useEffect(() => {
    setServerPushAllowed(Boolean(user) && !isGuest);
  }, [user, isGuest]);

  useEffect(() => {
    if (!user || isGuest) return;

    const unsub = useAppStore.subscribe((state, prev) => {
      if (!hydrated.current) return;

      const sessionChanged =
        state.plan !== prev.plan ||
        state.currentBlock !== prev.currentBlock ||
        state.sessionPhase !== prev.sessionPhase ||
        state.remainingSeconds !== prev.remainingSeconds ||
        state.isRunning !== prev.isRunning ||
        state.timerEndsAt !== prev.timerEndsAt ||
        state.routeExtensionSession !== prev.routeExtensionSession ||
        state.isStudying !== prev.isStudying ||
        state.studyingStartedAt !== prev.studyingStartedAt ||
        state.studyingElapsedSeconds !== prev.studyingElapsedSeconds ||
        state.freeTimeAwaitingContinue !== prev.freeTimeAwaitingContinue ||
        state.freeTimeCompletedMinutes !== prev.freeTimeCompletedMinutes ||
        state.freeTimeContinueMode !== prev.freeTimeContinueMode ||
        state.restFirstPath !== prev.restFirstPath ||
        state.restFirstSpecialFreeTimeOnly !== prev.restFirstSpecialFreeTimeOnly ||
        state.restFirstExtensionActive !== prev.restFirstExtensionActive ||
        state.studyPickup !== prev.studyPickup ||
        state.studyPickupTasks !== prev.studyPickupTasks ||
        state.studyBookingMemory !== prev.studyBookingMemory ||
        state.studyPickupAwaitingContinue !== prev.studyPickupAwaitingContinue ||
        state.studyStarts !== prev.studyStarts ||
        state.cosmos !== prev.cosmos;

      const profileChanged =
        state.profile !== prev.profile ||
        state.setupLockedAt !== prev.setupLockedAt ||
        state.todayMinutes !== prev.todayMinutes ||
        state.userSelectedTodayTotalMinutes !== prev.userSelectedTodayTotalMinutes ||
        state.todaySubjectIds !== prev.todaySubjectIds;

      if (sessionChanged) {
        persistSessionSnapshot(user.uid);
      }

      if (profileChanged && hasSetupInfo(state.profile)) {
        persistProfileSnapshot(user.uid);
        if (isCloudSetupLocked(enforceSetupLock(pickCloudStateFromStore()))) {
          lockSetupPermanently(user.uid);
        }
      }

      clearSaveTimer();
      saveTimer.current = setTimeout(() => {
        const cloudState = pickLiveCloudState();
        if (!shouldPersistToCloud(cloudState)) return;
        saveUserDataViaApi(cloudState).catch(() => {});
        persistLocal(user.uid, cloudState);
      }, 800);
    });

    return () => {
      unsub();
      clearSaveTimer();
    };
  }, [user, clearSaveTimer, persistLocal]);

  const startGuestSession = useCallback(() => {
    clearSaveTimer();
    clearGuestMode();
    enableGuestMode();
    useAppStore.getState().resetAll();
    setUser(null);
    setIsGuest(true);
    hydrated.current = false;
    hydratedUid.current = null;
    setLoading(false);
    setDataReady(true);
    setHydrateComplete(true);
  }, [clearSaveTimer]);

  const signInWithGoogle = async (): Promise<string | null> => {
    if (!supabase) {
      return configError
        ? translate(configError)
        : translate("login.supabaseNotConfigured");
    }
    clearGuestMode();
    setIsGuest(false);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        skipBrowserRedirect: true,
      },
    });
    if (error) return error.message;
    if (!data.url) return translate("login.googleUrlFailed");
    window.location.href = data.url;
    return null;
  };

  const signOut = async () => {
    if (isGuest) {
      clearGuestMode();
      clearSaveTimer();
      useAppStore.getState().resetAll();
      setIsGuest(false);
      setUser(null);
      setDataReady(true);
      setHydrateComplete(true);
      setLoading(false);
      return;
    }
    if (!supabase) return;
    explicitSignOut.current = true;
    clearSaveTimer();
    const uid = user?.uid;
    if (user) {
      await saveUserDataViaApi(pickLiveCloudState()).catch(() => {});
    }
    clearOnboardingCache();
    hydrated.current = false;
    hydratedUid.current = null;
    setDataReady(false);
    setHydrateComplete(false);
    // サインアウト前に予約・購読を消す（要ログイン）
    try {
      const { cancelAllServerPushGroups } = await import("@/lib/push/client");
      await cancelAllServerPushGroups("sign-out").catch(() => false);
    } catch {
      /* ignore */
    }
    try {
      if (
        typeof navigator !== "undefined" &&
        "serviceWorker" in navigator
      ) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          }).catch(() => {});
        }
      }
    } catch {
      /* ignore */
    }
    await supabase.auth.signOut();
    setUser(null);
    useAppStore.getState().resetAll();
    setDataReady(true);
    setHydrateComplete(true);
    setLoading(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isGuest,
        loading,
        dataReady,
        hydrateComplete,
        configError,
        supabaseUrl,
        supabaseAnonKey,
        signInWithGoogle,
        startGuestSession,
        signOut,
        saveCloudState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
