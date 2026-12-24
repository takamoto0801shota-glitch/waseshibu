"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAppRouter } from "@/hooks/useAppRouter";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAppAccess } from "@/hooks/useAppAccess";
import { useAuth } from "@/components/AuthProvider";
import { emitTapFeedback, emitV4Event } from "@/lib/feedback/emitV4Event";
import { formatTime } from "@/lib/timeFormat";
import { ONBOARDING_PATH } from "@/lib/onboardingGate";
import { shouldPersistAppData } from "@/lib/guestMode";
import {
  formatTodayDurationFields,
  isBelowMinBreakMinutes,
  parseBreakDurationFields,
} from "@/lib/todayDurationInput";
import { FreeTimeDurationSheet } from "@/components/FreeTimeDurationSheet";
import { BreakAfterTasksCard } from "@/components/BreakAfterTasksCard";
import { useTranslation } from "@/components/LocaleProvider";
import { RestFirstBreakCompleteView } from "@/components/RestFirstBreakCompleteView";
import { RewardTimerView } from "@/components/RewardTimerView";
import { SessionFlowChip } from "@/components/SessionFlowChip";
import {
  BREAK_AFTER_TASKS_SYNC_EVENT,
  fillOtherSubjectWhenEmpty,
  hasAfterTaskBody,
  hasBookableAfterTaskRows,
  hasCompleteAfterTaskRow,
  readAfterTaskRows,
} from "@/lib/breakAfterTasks";
import { resolveUserSelectedTodayTotal } from "@/lib/userTodayTotal";
import { recoverRestFirstFreeTimeAwaitingIfNeeded } from "@/lib/restFirstRecovery";
import { isStudyPickupAwaitingFlow } from "@/lib/studyPickup";
import { useAppStore } from "@/store/useAppStore";
import { persistSessionSnapshot } from "@/lib/sessionRestore";
import {
  buildStudyStart,
  firstStudyStartContent,
} from "@/lib/studyStarts";
import { allowIntentionalHomeNavigation } from "@/lib/homeNavigation";
import { HOME_PATH } from "@/lib/onboardingGate";

const PRESET_MINUTES = [5, 10, 20] as const;

type BreakSelection =
  | { kind: "preset"; minutes: number }
  | { kind: "custom"; minutes: number };

function durationInputClass(widthClass: string) {
  return `${widthClass} text-center text-3xl font-bold bg-transparent outline-none border-b-2 border-reward/50 v4-timer-gradient-reward leading-none`;
}

export default function BreakPage() {
  const { t } = useTranslation();
  const router = useAppRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { isGuest, loading, appReady, canUseApp } = useAppAccess();
  const userSelectedTodayTotal = useAppStore((s) =>
    resolveUserSelectedTodayTotal(s)
  );
  const currentBlock = useAppStore((s) => s.currentBlock);
  const remainingSeconds = useAppStore((s) => s.remainingSeconds);
  const isRunning = useAppStore((s) => s.isRunning);
  const isStudying = useAppStore((s) => s.isStudying);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const restFirstPath = useAppStore((s) => s.restFirstPath);
  const restFirstSpecialFreeTimeOnly = useAppStore(
    (s) => s.restFirstSpecialFreeTimeOnly
  );
  const restFirstExtensionActive = useAppStore((s) => s.restFirstExtensionActive);
  const freeTimeAwaitingContinue = useAppStore((s) => s.freeTimeAwaitingContinue);
  const freeTimeContinueMode = useAppStore((s) => s.freeTimeContinueMode);
  const freeTimeCompletedMinutes = useAppStore((s) => s.freeTimeCompletedMinutes);
  const studyPickup = useAppStore((s) => s.studyPickup);
  const subjectsEmpty = useAppStore((s) => s.profile.subjects.length === 0);
  const recordStudyStart = useAppStore((s) => s.recordStudyStart);
  const studyPickupTasks = useAppStore((s) => s.studyPickupTasks);
  const proceedAfterFreeTimeComplete = useAppStore(
    (s) => s.proceedAfterFreeTimeComplete
  );
  const studyPickupAwaitingContinue = useAppStore(
    (s) => s.studyPickupAwaitingContinue
  );
  const initRestFirstSpecialFreeTime = useAppStore(
    (s) => s.initRestFirstSpecialFreeTime
  );
  const extendFreeTimeAfterComplete = useAppStore(
    (s) => s.extendFreeTimeAfterComplete
  );
  const startSession = useAppStore((s) => s.startSession);
  const setRestFirstPath = useAppStore((s) => s.setRestFirstPath);
  const setRunning = useAppStore((s) => s.setRunning);
  const completeRewardBlock = useAppStore((s) => s.completeRewardBlock);
  const updateTensionBonusMinutes = useAppStore(
    (s) => s.updateTensionBonusMinutes
  );

  const [selection, setSelection] = useState<BreakSelection | null>(null);
  const [extendSheetOpen, setExtendSheetOpen] = useState(false);
  const [showAfterTasksHint, setShowAfterTasksHint] = useState(false);
  const [showMinBreakHint, setShowMinBreakHint] = useState(false);
  const openedExtendFromQuery = useRef(false);
  const startedLockRef = useRef(false);
  const restStartIdRef = useRef("");

  useEffect(() => {
    if (selection && !isBelowMinBreakMinutes(selection.minutes)) {
      setShowMinBreakHint(false);
    }
  }, [selection]);

  const durationFocusedRef = useRef(false);
  const [hoursText, setHoursText] = useState(() =>
    formatTodayDurationFields(userSelectedTodayTotal).hoursText
  );
  const [minutesText, setMinutesText] = useState(() =>
    formatTodayDurationFields(userSelectedTodayTotal).minutesText
  );

  useEffect(() => {
    if (loading || !appReady) return;
    if (isGuest) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!canUseApp) {
      router.replace(ONBOARDING_PATH);
    }
  }, [loading, appReady, isGuest, user, canUseApp, router]);

  // 勉強セッション画面は廃止。勉強中の名残で /break に来たらホームへ戻す
  useEffect(() => {
    if (loading || !appReady) return;
    if (isStudying && studyingStartedAt != null) {
      router.replace("/home");
      return;
    }
    if (
      freeTimeAwaitingContinue &&
      freeTimeContinueMode === "resume-study"
    ) {
      router.replace("/home");
      return;
    }
    if (
      currentBlock?.type === "reward" &&
      isStudying &&
      !restFirstPath &&
      !restFirstSpecialFreeTimeOnly &&
      !restFirstExtensionActive
    ) {
      router.replace("/home");
    }
  }, [
    loading,
    appReady,
    freeTimeAwaitingContinue,
    freeTimeContinueMode,
    currentBlock,
    isStudying,
    studyingStartedAt,
    restFirstPath,
    restFirstSpecialFreeTimeOnly,
    restFirstExtensionActive,
    router,
  ]);

  // 予約フロー中にタイマー終了した／誤って完了UIに居る → 予約完了画面へ
  useEffect(() => {
    if (loading || !appReady) return;
    if (currentBlock) return;
    if (
      !isStudyPickupAwaitingFlow({
        studyPickup,
        studyPickupAwaitingContinue,
      })
    ) {
      return;
    }
    const extend = searchParams.get("extend") === "1";
    router.replace(extend ? "/pickup-complete?extend=1" : "/pickup-complete");
  }, [
    loading,
    appReady,
    currentBlock,
    studyPickup,
    studyPickupAwaitingContinue,
    searchParams,
    router,
  ]);

  // 完了待ちフラグ欠損 → セットアップに落とさない（終了通知・危機通知の復帰含む）
  useEffect(() => {
    if (loading || !appReady) return;
    // 稼働中の勉強があるときは休憩完了待ちを復元しない
    if (isStudying && studyingStartedAt != null) return;
    // 予約フロー中は休憩完了待ちを復活させない
    if (
      isStudyPickupAwaitingFlow({
        studyPickup,
        studyPickupAwaitingContinue,
      })
    ) {
      return;
    }
    recoverRestFirstFreeTimeAwaitingIfNeeded();
  }, [
    loading,
    appReady,
    currentBlock,
    freeTimeAwaitingContinue,
    restFirstPath,
    studyPickup,
    studyPickupAwaitingContinue,
    isStudying,
    studyingStartedAt,
  ]);

  // 延長推奨通知（?extend=1）→ 完了画面上で延長シートを開く
  // 完了復帰（?resume=1）→ 完了UIへ（シートは開かない）
  useEffect(() => {
    if (loading || !appReady) return;
    if (openedExtendFromQuery.current) return;
    const extend = searchParams.get("extend") === "1";
    const resume = searchParams.get("resume") === "1";
    if (!extend && !resume) return;

    // 予約フローなら予約完了画面へ（休憩完了に落とさない）
    if (
      isStudyPickupAwaitingFlow({
        studyPickup,
        studyPickupAwaitingContinue,
      })
    ) {
      openedExtendFromQuery.current = true;
      router.replace(extend ? "/pickup-complete?extend=1" : "/pickup-complete");
      return;
    }

    openedExtendFromQuery.current = true;

    const live = useAppStore.getState();
    if (live.isStudying && live.studyingStartedAt != null) {
      router.replace("/home");
      return;
    }

    // 期限切れブロックが残っていると延長シートが開かない → 先に壁時計同期で完了へ
    useAppStore.getState().syncTimerFromWallClock();
    recoverRestFirstFreeTimeAwaitingIfNeeded({ force: extend });
    if (extend && !useAppStore.getState().currentBlock) {
      setExtendSheetOpen(true);
    }
    router.replace("/break");
  }, [
    loading,
    appReady,
    searchParams,
    router,
    studyPickup,
    studyPickupAwaitingContinue,
  ]);

  useEffect(() => {
    if (durationFocusedRef.current) return;
    const formatted = formatTodayDurationFields(userSelectedTodayTotal);
    setHoursText(formatted.hoursText);
    setMinutesText(formatted.minutesText);
  }, [userSelectedTodayTotal]);

  useEffect(() => {
    const clearHintIfReady = () => {
      const rows = readAfterTaskRows();
      if (
        hasCompleteAfterTaskRow(rows) ||
        hasBookableAfterTaskRows(rows, subjectsEmpty)
      ) {
        setShowAfterTasksHint(false);
      }
    };
    clearHintIfReady();
    window.addEventListener(BREAK_AFTER_TASKS_SYNC_EVENT, clearHintIfReady);
    return () => {
      window.removeEventListener(BREAK_AFTER_TASKS_SYNC_EVENT, clearHintIfReady);
    };
  }, [subjectsEmpty]);

  if (loading || !appReady || (!isGuest && !canUseApp)) {
    return <LoadingScreen />;
  }

  const commitCustomMinutes = () => {
    return parseBreakDurationFields(
      hoursText,
      minutesText,
      userSelectedTodayTotal
    );
  };

  const customMinutes = commitCustomMinutes();
  const customSelected =
    selection?.kind === "custom" && selection.minutes === customMinutes;

  const handleStart = () => {
    if (!selection) return;
    if (selection.minutes <= 0) return;

    if (isBelowMinBreakMinutes(selection.minutes)) {
      setShowMinBreakHint(true);
      setShowAfterTasksHint(false);
      return;
    }
    setShowMinBreakHint(false);

    const rows = fillOtherSubjectWhenEmpty(readAfterTaskRows(), subjectsEmpty);
    if (!hasBookableAfterTaskRows(rows, subjectsEmpty) && !hasAfterTaskBody(rows)) {
      setShowAfterTasksHint(true);
      return;
    }
    if (!hasBookableAfterTaskRows(rows, subjectsEmpty)) {
      setShowAfterTasksHint(true);
      return;
    }
    if (subjectsEmpty) {
      useAppStore.getState().setStudyPickupTasks(rows);
    }
    setShowAfterTasksHint(false);

    emitTapFeedback("reward");
    emitV4Event("free_time_start", { freeTimeMinutes: selection.minutes });

    setRestFirstPath(true);
    initRestFirstSpecialFreeTime(selection.minutes);
    startSession({ autoRun: true });
    if (!useAppStore.getState().currentBlock) return;
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
  };

  const handleRewardFinish = () => {
    completeRewardBlock();
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
  };

  const handleStarted = () => {
    if (startedLockRef.current) return;
    startedLockRef.current = true;
    if (!restStartIdRef.current) {
      restStartIdRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? `break:${crypto.randomUUID()}`
          : `break:${Date.now().toString(36)}`;
    }
    const { content, subjectId } = firstStudyStartContent(studyPickupTasks);
    recordStudyStart(
      buildStudyStart({
        id: restStartIdRef.current,
        content,
        subjectId,
      })
    );
    proceedAfterFreeTimeComplete();
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
    allowIntentionalHomeNavigation();
    router.replace(HOME_PATH);
  };

  const handleExtendCommit = (minutes: number) => {
    emitV4Event("free_time_start", { freeTimeMinutes: minutes });
    extendFreeTimeAfterComplete(minutes);
    if (user && shouldPersistAppData()) persistSessionSnapshot(user.uid);
  };

  // 勉強セッション側の自由時間タイマーは出さない。ホームへ戻す
  if (
    currentBlock?.type === "reward" &&
    isStudying &&
    !restFirstPath &&
    !restFirstSpecialFreeTimeOnly &&
    !restFirstExtensionActive &&
    !freeTimeAwaitingContinue
  ) {
    return <LoadingScreen />;
  }

  if (freeTimeAwaitingContinue && !currentBlock) {
    // 予約フローは上の effect で /pickup-complete へ。描画しない
    if (
      isStudyPickupAwaitingFlow({
        studyPickup,
        studyPickupAwaitingContinue,
      })
    ) {
      return <LoadingScreen />;
    }
    return (
      <>
        <RestFirstBreakCompleteView
          completedMinutes={freeTimeCompletedMinutes}
          onStarted={handleStarted}
          onExtend={() => setExtendSheetOpen(true)}
        />
        <FreeTimeDurationSheet
          open={extendSheetOpen}
          onClose={() => setExtendSheetOpen(false)}
          onCommit={handleExtendCommit}
          title={t("break.extendTitle")}
          description={t("break.extendDesc")}
          commitLabel={t("break.extendStart")}
        />
      </>
    );
  }

  // 実行中の休憩（初回・延長）。フラグ欠損でも reward ブロックがあればタイマーを出す
  const activeBreakBlock =
    currentBlock?.type === "reward" &&
    (restFirstSpecialFreeTimeOnly ||
      restFirstExtensionActive ||
      restFirstPath ||
      !isStudying)
      ? currentBlock
      : null;

  if (activeBreakBlock) {
    const isPreview =
      !isRunning &&
      remainingSeconds === activeBreakBlock.durationMinutes * 60;
    const isInitialBreak = restFirstSpecialFreeTimeOnly;

    return (
      <RewardTimerView
        block={activeBreakBlock}
        remainingSeconds={remainingSeconds}
        isPreview={isPreview}
        isRunning={isRunning}
        nextSubject={null}
        allowSpecialFreeTimeMinuteEdit={isInitialBreak}
        onSpecialFreeTimeMinutesCommit={updateTensionBonusMinutes}
        onStart={() => setRunning(true)}
        onFinish={handleRewardFinish}
      />
    );
  }

  return (
    <div className="app-screen-shell cosmos-navy-bg">
      <SessionFlowChip>{t("break.chip")}</SessionFlowChip>

      <main className="flex-1 flex flex-col max-w-md mx-auto w-full px-5 min-h-0 overflow-y-auto">
        <div className="break-setup-stack mt-3 flex flex-col gap-4 pb-4">
          <div className="text-center shrink-0">
            <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight">
              {t("break.title")}
              <span className="v4-title-gradient">{t("break.titleAccent")}</span>
              {t("break.titleSuffix")}
            </h1>
            <p className="mt-3 text-sm text-muted/85 leading-relaxed whitespace-pre-line">
              {t("break.subtitle")}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            {PRESET_MINUTES.map((minutes) => {
              const active =
                selection?.kind === "preset" && selection.minutes === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => {
                    emitTapFeedback("light");
                    setSelection({ kind: "preset", minutes });
                  }}
                  aria-pressed={active}
                  className={`v4-btn-tap v4-preset-card min-h-[5.5rem] ${
                    active ? "v4-preset-card-active" : ""
                  }`}
                >
                  <span className="text-2xl font-bold v4-preset-number">
                    {minutes}
                  </span>
                  <span className="text-xs font-semibold text-muted mt-1">
                    {t("common.min")}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              setSelection({ kind: "custom", minutes: customMinutes })
            }
            aria-pressed={customSelected}
            className={`v4-btn-tap v4-hero-card v4-hero-card--reward w-full text-left px-5 py-5 shrink-0 ${
              customSelected ? "ring-2 ring-reward/40" : ""
            }`}
          >
            <p className="text-xs font-bold text-muted mb-3 text-center tracking-[0.1em]">
              {t("common.enterOwnTime")}
            </p>
            <div
              className="flex items-baseline justify-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-baseline gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={hoursText}
                  onChange={(e) => {
                    setHoursText(e.target.value);
                    setSelection({
                      kind: "custom",
                      minutes: parseBreakDurationFields(
                        e.target.value,
                        minutesText,
                        userSelectedTodayTotal
                      ),
                    });
                  }}
                  onFocus={() => {
                    durationFocusedRef.current = true;
                    setSelection({
                      kind: "custom",
                      minutes: customMinutes,
                    });
                  }}
                  onBlur={() => {
                    durationFocusedRef.current = false;
                    const total = commitCustomMinutes();
                    const formatted = formatTodayDurationFields(total);
                    setHoursText(formatted.hoursText);
                    setMinutesText(formatted.minutesText);
                    setSelection({ kind: "custom", minutes: total });
                  }}
                  placeholder="0"
                  className={durationInputClass("w-14")}
                  aria-label={t("break.breakHoursAria")}
                />
                <span className="text-base font-bold text-muted pb-1">h</span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={minutesText}
                  onChange={(e) => {
                    setMinutesText(e.target.value);
                    setSelection({
                      kind: "custom",
                      minutes: parseBreakDurationFields(
                        hoursText,
                        e.target.value,
                        userSelectedTodayTotal
                      ),
                    });
                  }}
                  onFocus={() => {
                    durationFocusedRef.current = true;
                    setSelection({
                      kind: "custom",
                      minutes: customMinutes,
                    });
                  }}
                  onBlur={() => {
                    durationFocusedRef.current = false;
                    const total = commitCustomMinutes();
                    const formatted = formatTodayDurationFields(total);
                    setHoursText(formatted.hoursText);
                    setMinutesText(formatted.minutesText);
                    setSelection({ kind: "custom", minutes: total });
                  }}
                  placeholder="0"
                  className={durationInputClass("w-14")}
                  aria-label={t("break.breakMinutesAria")}
                />
                <span className="text-base font-bold text-muted pb-1">m</span>
              </div>
            </div>
            {customSelected && customMinutes > 0 ? (
              <p className="mt-3 text-center text-sm font-bold v4-timer-gradient-reward">
                {t("break.breakDuration", {
                  duration: formatTime(customMinutes * 60),
                })}
              </p>
            ) : null}
          </button>

          <BreakAfterTasksCard />
        </div>
      </main>

      <div className="app-screen-footer">
        {showAfterTasksHint ? (
          <p className="mb-2 text-center text-[0.7rem] font-medium leading-snug text-muted/70">
            {t("break.afterTasksStartHint")}
          </p>
        ) : null}
        <button
          type="button"
          onClick={handleStart}
          disabled={!selection || selection.minutes <= 0}
          className="v4-btn-gradient-reward v4-btn-tap v4-btn-tap--reward w-full h-14 text-lg font-bold disabled:opacity-50"
        >
          {t("break.startBreak")}
        </button>
        {showMinBreakHint ? (
          <p className="mt-2 text-center text-[0.7rem] font-medium leading-snug text-muted/70">
            {t("break.minDurationHint")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
