"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AstrofocusSpinner } from "@/components/AstrofocusSpinner";
import { useAuth } from "@/components/AuthProvider";
import { useTranslation } from "@/components/LocaleProvider";
import { useAppRouter } from "@/hooks/useAppRouter";
import { isCosmosMapPath } from "@/lib/cosmos/paths";
import { HOME_PATH } from "@/lib/onboardingGate";
import { allowIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { isV4FreeTimeRewardBlock } from "@/lib/notifications/isV4FreeTimeReward";
import { shouldPersistAppData } from "@/lib/guestMode";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import { useAppStore } from "@/store/useAppStore";
import { useNavigationBusyStore } from "@/store/useNavigationBusyStore";

const ALWAYS_HIDDEN_PATHS = [
  "/login",
  "/auth/callback",
  "/big-bang",
  "/complete",
  "/records/voyage",
];
/** ホーム本体は通常非表示。読み込み中だけ左上にインジケータを出す */
const HOME_LIKE_PATHS = [HOME_PATH, "/"];
const STUDY_SAVE_PATHS = ["/session", "/study"];

function useSessionTimerRunning(): boolean {
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const currentBlock = useAppStore((s) => s.currentBlock);
  const isRunning = useAppStore((s) => s.isRunning);
  const plan = useAppStore((s) => s.plan);
  const restFirstSpecialFreeTimeOnly = useAppStore(
    (s) => s.restFirstSpecialFreeTimeOnly
  );
  const restFirstExtensionActive = useAppStore(
    (s) => s.restFirstExtensionActive
  );
  const restFirstPath = useAppStore((s) => s.restFirstPath);

  const studyTimerActive =
    (isStudying && studyingStartedAt != null) ||
    (isRunning && currentBlock?.type === "study");

  const freeTimeTimerActive =
    isRunning &&
    isV4FreeTimeRewardBlock({
      currentBlock,
      plan,
      restFirstSpecialFreeTimeOnly,
      restFirstExtensionActive,
      restFirstPath,
    });

  return studyTimerActive || freeTimeTimerActive;
}

/** 左上固定のホームへ戻るボタン（押下・読み込み中を明示） */
export function HomeBackButton() {
  const pathname = usePathname();
  const router = useAppRouter();
  const { t } = useTranslation();
  const { user, loading, hydrateComplete } = useAuth();
  const commitPendingStudyProgress = useAppStore(
    (s) => s.commitPendingStudyProgress
  );
  const beginBusy = useNavigationBusyStore((s) => s.begin);
  const endBusy = useNavigationBusyStore((s) => s.end);
  const [pressed, setPressed] = useState(false);
  const [queued, setQueued] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [clientReady, setClientReady] = useState(false);
  const sessionTimerRunning = useSessionTimerRunning();

  useEffect(() => {
    setClientReady(true);
  }, []);

  const preparing = clientReady && (loading || !hydrateComplete);
  const busy = preparing || queued || navigating;
  const onHomeLike = HOME_LIKE_PATHS.some((p) => pathname === p);
  const onCosmosMap = isCosmosMapPath(pathname);
  const alwaysHidden = ALWAYS_HIDDEN_PATHS.some((p) => pathname === p);
  // ホームでも読み込み中は表示。完了後のホームでは非表示。
  // 勉強・自由時間のタイマー進行中も非表示（太陽系図は「←戻る」を出す）
  const hidden =
    alwaysHidden ||
    (onHomeLike && !busy) ||
    (sessionTimerRunning && !onCosmosMap);

  // 左上がぐるぐるのときは中央も同期
  useEffect(() => {
    if (busy && !hidden) beginBusy("home-back");
    else endBusy("home-back");
    return () => endBusy("home-back");
  }, [busy, hidden, beginBusy, endBusy]);

  useEffect(() => {
    // 到着・引き戻しどちらでも「移動中」を残さない
    setNavigating(false);
    setQueued(false);
  }, [pathname]);

  useEffect(() => {
    if (!queued || preparing) return;
    setNavigating(true);
    allowIntentionalHomeNavigation();
    router.push(HOME_PATH);
    setQueued(false);
  }, [queued, preparing, router]);

  useEffect(() => {
    if (!pressed) return;
    const id = window.setTimeout(() => setPressed(false), 220);
    return () => window.clearTimeout(id);
  }, [pressed]);

  if (hidden) return null;

  const saveThenGoHome = () => {
    if (STUDY_SAVE_PATHS.some((p) => pathname === p || pathname?.startsWith(p))) {
      commitPendingStudyProgress();
      if (user && shouldPersistAppData()) {
        persistSessionSnapshot(user.uid);
      }
    }
  };

  const navigate = () => {
    if (onHomeLike) return;
    setPressed(true);
    if (onCosmosMap) {
      setNavigating(true);
      if (typeof window !== "undefined" && window.history.length > 1) {
        router.back();
      } else {
        router.replace(HOME_PATH);
      }
      return;
    }
    saveThenGoHome();
    allowIntentionalHomeNavigation();
    if (preparing) {
      setQueued(true);
      return;
    }
    setNavigating(true);
    router.push(HOME_PATH);
  };

  const label =
    navigating || queued
      ? t("common.navigating")
      : preparing
        ? t("common.loading")
        : onCosmosMap
          ? t("common.back")
          : t("common.home");

  return (
    <button
      type="button"
      onClick={navigate}
      disabled={onHomeLike}
      aria-busy={busy}
      aria-label={
        onCosmosMap
          ? t("common.back")
          : busy
            ? t("common.backToHomeBusy", { label })
            : t("common.backToHome")
      }
      className={`home-back-btn v4-btn-tap${pressed ? " home-back-btn--pressed" : ""}${
        busy ? " home-back-btn--busy" : ""
      }`}
    >
      {busy ? <AstrofocusSpinner size="sm" /> : <span aria-hidden>←</span>}
      <span>{label}</span>
    </button>
  );
}
