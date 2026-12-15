"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  FreeTimeDurationSheet,
  STUDY_TIMER_PRESET_MINUTES,
} from "@/components/FreeTimeDurationSheet";
import { FocusSessionShield } from "@/components/FocusSessionShield";
import { PlanetVisual } from "@/components/cosmos/PlanetVisual";
import { StudySplitCustomizeModal } from "@/components/StudySplitCustomizeModal";
import { StudySplitLiveRail } from "@/components/StudySplitLiveRail";
import { StudyTimingModePicker } from "@/components/StudyTimingModePicker";
import { useAuth } from "@/components/AuthProvider";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { useAppRouter } from "@/hooks/useAppRouter";
import { useCosmosPlanetSize } from "@/hooks/useCosmosPlanetSize";
import { useV4StudyMilestones } from "@/hooks/useV4StudyMilestones";
import {
  bodyHoursProgressLabel,
  bodyProgressRatio,
  isBodyComplete,
  previewCosmosWithLiveSeconds,
  resolveDisplayBodyId,
} from "@/lib/cosmos/progress";
import { resolveCosmosMapHref } from "@/lib/cosmos/paths";
import { minutesToNextEvolutionStage } from "@/lib/cosmos/studyCompletionReward";
import { COSMOS_UI_ENABLED } from "@/lib/cosmos/uiEnabled";
import { shouldOfferFocusHoldback } from "@/lib/focusShield";
import { usePageVisibility, isPageVisible } from "@/hooks/usePageVisibility";
import { deliverStudyEndAlert } from "@/lib/notifications/foregroundAlerts";
import { EVENT_END_BACKUP_MS } from "@/lib/notifications/leadWarningTiming";
import { cancelStudyEndNotification } from "@/lib/notifications/notificationService";
import {
  startPlanetCompleteConfettiLoop,
  stopPlanetCompleteConfettiLoop,
} from "@/lib/feedback/dayCompleteFanfare";
import { emitTapFeedback, emitV4Event } from "@/lib/feedback/emitV4Event";
import { translateSubject } from "@/lib/i18n/catalog";
import {
  refreshStudySplitRowsForDisplay,
  resolveStudySplitSubjectLabel,
} from "@/lib/studySplit/model";
import {
  cancelStudySplitLocalNotifications,
  syncStudySplitLocalNotifications,
} from "@/lib/studySplit/notifications";
import {
  loadStudySplitState,
  saveStudySplitState,
} from "@/lib/studySplit/storage";
import type { StudySplitRow } from "@/lib/studySplit/types";
import { formatElapsedStudyTime, formatTime } from "@/lib/timeFormat";
import {
  resolveStudyingElapsedSeconds,
  resolveStudyingLiveSegmentSeconds,
} from "@/lib/v4Session";
import { useAppStore } from "@/store/useAppStore";
import "@/app/cosmos-planet.css";

interface StudyingViewProps {
  onEnterFreeTime: (minutes: number) => void;
  onFinishDay: () => void;
}

/** Version4: 勉強中（経過タイマー or カウントダウン＋フォーカス惑星） */
export function StudyingView({
  onEnterFreeTime,
  onFinishDay,
}: StudyingViewProps) {
  const router = useAppRouter();
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { user } = useAuth();
  const [freeTimeSheetOpen, setFreeTimeSheetOpen] = useState(false);
  const [extendSheetOpen, setExtendSheetOpen] = useState(false);
  const [holdbackOpen, setHoldbackOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitRows, setSplitRows] = useState<StudySplitRow[]>([]);

  const cosmos = useAppStore((s) => s.cosmos);
  const profileSubjects = useAppStore((s) => s.profile.subjects);
  const studyingStartedAt = useAppStore((s) => s.studyingStartedAt);
  const studyingElapsedSeconds = useAppStore((s) => s.studyingElapsedSeconds);
  const studyTimingMode = useAppStore((s) => s.studyTimingMode);
  const studyTimerEndsAt = useAppStore((s) => s.studyTimerEndsAt);
  const studyTimerRemainingSeconds = useAppStore(
    (s) => s.studyTimerRemainingSeconds
  );
  const studyTimerEnded = useAppStore((s) => s.studyTimerEnded);
  const markStudyTimerEnded = useAppStore((s) => s.markStudyTimerEnded);
  const extendStudyTimer = useAppStore((s) => s.extendStudyTimer);
  const startStudying = useAppStore((s) => s.startStudying);
  const continueStudyingSession = useAppStore((s) => s.continueStudyingSession);
  const [now, setNow] = useState(() => Date.now());
  const visibility = usePageVisibility();
  const endHandledRef = useRef<number | null>(null);

  const isTimerMode = studyTimingMode === "timer";
  const isRunning = studyingStartedAt != null && !studyTimerEnded;
  const canContinueFromBefore = studyingElapsedSeconds > 0;

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const studyTimerActive =
    isTimerMode &&
    !studyTimerEnded &&
    studyTimerEndsAt != null &&
    studyingStartedAt != null;

  // 0:00 で止めず、終了瞬間に「勉強時間終了！」へ切り替え＋通知は1回だけ
  useEffect(() => {
    if (!studyTimerActive || studyTimerEndsAt == null) return;
    if (now < studyTimerEndsAt) return;
    if (endHandledRef.current === studyTimerEndsAt) {
      if (!studyTimerEnded) markStudyTimerEnded();
      return;
    }
    endHandledRef.current = studyTimerEndsAt;
    if (isPageVisible(visibility)) {
      // 画面を見ているときはアプリ内アラートのみ。
      // end/backup 配信窓が終わるまでサーバー Push は消さない（dispatch 遅延対策）
      window.setTimeout(() => {
        void cancelStudyEndNotification({ includeServer: true });
      }, EVENT_END_BACKUP_MS + 2_000);
      deliverStudyEndAlert();
    }
    // 非表示中はサーバー Push に任せ、ここでは cancel しない
    markStudyTimerEnded();
  }, [
    studyTimerActive,
    studyTimerEndsAt,
    now,
    visibility,
    studyTimerEnded,
    markStudyTimerEnded,
  ]);

  const elapsedSeconds = resolveStudyingElapsedSeconds({
    studyingStartedAt,
    studyingElapsedSeconds,
    now,
  });
  const liveSegment = resolveStudyingLiveSegmentSeconds({
    studyingStartedAt,
    now,
  });
  const preview = useMemo(
    () => previewCosmosWithLiveSeconds(cosmos, liveSegment),
    [cosmos, liveSegment]
  );
  const focusId = resolveDisplayBodyId(preview);
  const planetProgress = bodyProgressRatio(preview, focusId);
  const hoursLabel = bodyHoursProgressLabel(preview, focusId);
  const planetSize = useCosmosPlanetSize();

  const nextStageTease = useMemo(() => {
    const { nextStage, minutesToNextStage } = minutesToNextEvolutionStage(
      focusId,
      planetProgress
    );
    if (nextStage == null || minutesToNextStage <= 0) return null;
    return { nextStage, minutesToNextStage };
  }, [focusId, planetProgress]);

  const timerRemainingSeconds =
    studyTimerEndsAt != null && studyingStartedAt != null
      ? Math.max(0, Math.ceil((studyTimerEndsAt - now) / 1000))
      : studyTimerRemainingSeconds != null
        ? studyTimerRemainingSeconds
        : 0;

  // 残り0秒の表示は出さず、終了UIへ即切替
  const showTimerEnded =
    (isTimerMode && studyTimerEnded) ||
    (studyTimerActive &&
      studyTimerEndsAt != null &&
      now >= studyTimerEndsAt);

  // 目標終了後の超過（+分:秒）
  const overtimeSeconds =
    showTimerEnded && studyTimerEndsAt != null
      ? Math.max(0, Math.floor((now - studyTimerEndsAt) / 1000))
      : 0;
  const overtimeLabel = `+${formatTime(overtimeSeconds)}`;
  const planetComplete =
    showTimerEnded && COSMOS_UI_ENABLED && isBodyComplete(preview, focusId);
  const focusBodyName = t(`cosmos.bodies.${focusId}`);

  useEffect(() => {
    if (!planetComplete) {
      stopPlanetCompleteConfettiLoop();
      return;
    }
    startPlanetCompleteConfettiLoop();
    return () => stopPlanetCompleteConfettiLoop();
  }, [planetComplete]);

  const displayIsTimer = isRunning && isTimerMode && !showTimerEnded;

  const displayTime = displayIsTimer
    ? formatTime(Math.max(1, timerRemainingSeconds))
    : formatElapsedStudyTime(elapsedSeconds);

  useV4StudyMilestones(isRunning && !showTimerEnded ? elapsedSeconds : 0);

  const beginStudying = () => {
    emitTapFeedback("study");
    emitV4Event("study_start");
    startStudying({
      timingMode: "elapsed",
      // 「勉強する（リセット）」は経過を0:00から。続きは continueStudyingSession
      preserveProgress: false,
      autoStart: true,
    });
  };

  const handleContinue = () => {
    emitTapFeedback("study");
    emitV4Event("study_start");
    continueStudyingSession();
  };

  const showNextTease =
    COSMOS_UI_ENABLED &&
    !!nextStageTease &&
    (showTimerEnded || isRunning);

  const requestFinishDay = () => {
    const offer = shouldOfferFocusHoldback({
      isRunning: isRunning && !showTimerEnded,
      studyTimerEnded: Boolean(showTimerEnded),
      isTimerMode,
      elapsedSeconds,
      timerRemainingSeconds: isTimerMode ? timerRemainingSeconds : null,
    });
    if (offer) {
      emitTapFeedback("light");
      setHoldbackOpen(true);
      return;
    }
    onFinishDay();
  };

  const focusRunning = isRunning && !showTimerEnded;
  const splitUserId = user?.uid ?? "guest";
  /** 区切りを保存・予約済みなら armed（派手塗り） */
  const splitArmed = splitRows.length > 0;
  const subjectOptions = useMemo(
    () =>
      profileSubjects
        .filter((s) => s.name.trim())
        .map((s) => ({ id: s.id, name: s.name })),
    [profileSubjects]
  );

  useEffect(() => {
    if (!focusRunning || studyingStartedAt == null) {
      // セッション外はローカル通知だけ止める。プラン自体は勉強内容と同じ寿命で残す
      void cancelStudySplitLocalNotifications();
      setSplitRows([]);
      return;
    }
    const saved = loadStudySplitState(splitUserId);
    const rows = saved?.rows?.length
      ? refreshStudySplitRowsForDisplay(saved.rows, studyingStartedAt)
      : [];
    setSplitRows(rows);
    if (rows.length === 0) return;

    saveStudySplitState({
      userId: splitUserId,
      sessionStartedAt: studyingStartedAt,
      rows,
      updatedAt: Date.now(),
    });
    void syncStudySplitLocalNotifications({
      rows,
      sessionStartedAt: studyingStartedAt,
      resolveSubject: (row) =>
        resolveStudySplitSubjectLabel(
          row,
          subjectOptions,
          (name) => translateSubject(name, locale),
          "",
          t("break.afterTasksOther")
        ),

      copy: {
        title: t("studySplit.notifyTitle"),
        bodyForSubject: (subject) =>
          t("studySplit.notifyBodySubject", { subject }),
        bodyGeneric: t("studySplit.notifyBodyGeneric"),
        untitledSubject: t("studySplit.subjectPlaceholder"),
        titleBreak: t("studySplit.notifyTitleBreak"),
        bodyBreak: t("studySplit.notifyBodyBreak"),
      },
    });
  }, [
    focusRunning,
    studyingStartedAt,
    splitUserId,
    subjectOptions,
    locale,
    t,
  ]);

  return (
    <>
      <div
        className={`w-full max-w-md mx-auto text-center px-1${
          focusRunning ? " studying-view--shielded" : ""
        }`}
      >
        {focusRunning ? (
          <div className="studying-focus-stage">
            <button
              type="button"
              className={`studying-customize-btn v4-btn-tap ${
                splitArmed
                  ? "studying-customize-btn--armed"
                  : "studying-customize-btn--idle"
              }`}
              aria-label={t("studySplit.customizeAria")}
              aria-pressed={splitArmed}
              onClick={() => {
                emitTapFeedback("study");
                setSplitModalOpen(true);
              }}
            >
              <span className="studying-customize-btn__spark" aria-hidden />
              {t("studySplit.customize")}
            </button>
            <div className="studying-focus-stage__aura" aria-hidden />
            <FocusSessionShield mode="chip" />
            {splitArmed ? (
              <StudySplitLiveRail
                rows={splitRows}
                nowMs={now}
                subjects={subjectOptions}
              />
            ) : null}
            {COSMOS_UI_ENABLED ? (
              <div
                className="mb-2 cosmos-home-planet studying-cosmos-planet"
                style={{ height: planetSize }}
              >
                <div className="cosmos-home-planet__hit">
                  <PlanetVisual
                    id={focusId}
                    progress={Math.max(0.02, planetProgress)}
                    size={planetSize}
                    active
                    living
                    interactive
                    onTap={() => router.push(resolveCosmosMapHref())}
                  />
                  <span className="cosmos-home-planet__hours cosmos-home-planet__hours--study">
                    {hoursLabel}
                  </span>
                </div>
              </div>
            ) : null}
            <div className="studying-focus-hero">
              <div className="studying-focus-hero__rings" aria-hidden>
                <span className="studying-focus-hero__ring studying-focus-hero__ring--outer" />
                <span className="studying-focus-hero__ring studying-focus-hero__ring--inner" />
              </div>
              <p className="studying-focus-hero__time tabular-nums">
                {displayTime}
              </p>
              <p className="studying-focus-hero__label">
                {displayIsTimer
                  ? t("session.timerRemainingLabel")
                  : t("session.elapsedLabel")}
              </p>
            </div>
            <div className="studying-focus-actions">
              <p className="studying-focus-actions__copy">
                {t("session.progressSaved")}
              </p>
              <button
                type="button"
                onClick={() => {
                  emitTapFeedback("reward");
                  setFreeTimeSheetOpen(true);
                }}
                className="v4-btn-gradient-reward v4-btn-tap v4-btn-tap--reward studying-focus-actions__primary w-full"
              >
                {t("session.enterFreeTime")}
              </button>
              <button
                type="button"
                onClick={requestFinishDay}
                className="studying-view__done-quiet v4-btn-tap w-full"
              >
                {t("session.doneForToday")}
              </button>
            </div>
            {showNextTease && nextStageTease ? (
              <div className="studying-next-tease" aria-live="polite">
                <p className="studying-next-tease__line">
                  {t("closing.nextEvolutionMins", {
                    n: nextStageTease.minutesToNextStage,
                  })}
                </p>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {COSMOS_UI_ENABLED ? (
              <div
                className="mb-3 cosmos-home-planet studying-cosmos-planet"
                style={{ height: planetSize }}
              >
                <div className="cosmos-home-planet__hit">
                  <PlanetVisual
                    id={focusId}
                    progress={Math.max(0.02, planetProgress)}
                    size={planetSize}
                    active
                    living
                    interactive
                    onTap={() => router.push(resolveCosmosMapHref())}
                  />
                  <span className="cosmos-home-planet__hours cosmos-home-planet__hours--study">
                    {hoursLabel}
                  </span>
                </div>
              </div>
            ) : null}

            {showTimerEnded ? (
              <div className="study-goal-reached-block">
                <div className="mb-4 px-2 py-2 min-h-[6.5rem] flex flex-col items-center justify-center">
                  <div className="study-goal-reached">
                    {planetComplete ? null : (
                      <p className="study-goal-reached__eyebrow">
                        {t("session.overtimeLabel")}
                      </p>
                    )}
                    <p className="study-goal-reached__time tabular-nums">
                      {overtimeLabel}
                    </p>
                    <p className="study-goal-reached__title v4-title-gradient whitespace-pre-line">
                      {planetComplete
                        ? t("session.planetCompleteTitle", {
                            name: focusBodyName,
                          })
                        : t("session.studyTimerEndedTitle")}
                    </p>
                    {planetComplete ? (
                      <p className="study-goal-reached__hint">
                        {t("session.planetCompleteNextHint")}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="study-goal-reached__actions">
                  <button
                    type="button"
                    onClick={() => {
                      emitTapFeedback("study");
                      setExtendSheetOpen(true);
                    }}
                    className="study-goal-reached__btn-extend v4-btn-tap v4-btn-tap--study w-full"
                  >
                    {t("session.extendStudyTimer")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      emitTapFeedback("reward");
                      setFreeTimeSheetOpen(true);
                    }}
                    className="v4-btn-gradient-reward v4-btn-tap v4-btn-tap--reward study-goal-reached__btn-primary w-full"
                  >
                    {t("session.enterFreeTime")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      emitTapFeedback("light");
                      onFinishDay();
                    }}
                    className="study-goal-reached__btn-quiet v4-btn-tap w-full"
                  >
                    {t("session.doneForToday")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 text-left">
                <StudyTimingModePicker
                  mode={null}
                  onSelectElapsed={beginStudying}
                />
                {canContinueFromBefore ? (
                  <button
                    type="button"
                    onClick={handleContinue}
                    className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full h-14 text-lg font-bold"
                  >
                    {t("study.continueFromBefore")}
                  </button>
                ) : null}
              </div>
            )}

            {showTimerEnded && showNextTease && nextStageTease ? (
              <div className="studying-session__bottom-band">
                <div className="studying-next-tease" aria-live="polite">
                  <p className="studying-next-tease__line">
                    {t("closing.nextEvolutionMins", {
                      n: nextStageTease.minutesToNextStage,
                    })}
                  </p>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>

      <FreeTimeDurationSheet
        open={freeTimeSheetOpen}
        onClose={() => setFreeTimeSheetOpen(false)}
        onCommit={(minutes) => {
          setFreeTimeSheetOpen(false);
          onEnterFreeTime(minutes);
        }}
      />

      <FreeTimeDurationSheet
        open={extendSheetOpen}
        onClose={() => setExtendSheetOpen(false)}
        onCommit={(minutes) => {
          setExtendSheetOpen(false);
          extendStudyTimer(minutes);
        }}
        title={t("study.timerSheetTitle")}
        description={t("study.timerSheetDesc")}
        commitLabel={t("study.timerSheetExtendStart")}
        presetMinutes={STUDY_TIMER_PRESET_MINUTES}
        defaultMinutes={30}
        variant="study"
      />

      <FocusSessionShield
        mode="holdback"
        open={holdbackOpen}
        onStay={() => setHoldbackOpen(false)}
        onLeave={() => {
          setHoldbackOpen(false);
          onFinishDay();
        }}
      />

      {focusRunning && studyingStartedAt != null ? (
        <StudySplitCustomizeModal
          open={splitModalOpen}
          onClose={() => setSplitModalOpen(false)}
          userId={splitUserId}
          sessionStartedAt={studyingStartedAt}
          initialRows={splitRows}
          subjects={subjectOptions}
          onSaved={setSplitRows}
        />
      ) : null}
    </>
  );
}
