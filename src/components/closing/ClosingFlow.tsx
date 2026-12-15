"use client";

import { useEffect, useRef, useState } from "react";
import { EarthStageTransition } from "@/components/closing/EarthStageTransition";
import { ClosingProgressGauge } from "@/components/closing/ClosingProgressGauge";
import { SunGradientText } from "@/components/SunGradientText";
import { useTranslation } from "@/components/LocaleProvider";
import {
  CLOSING_PHASE_MS,
  closingGaugeAnimMs,
  nextClosingPhase,
  type ClosingPhase,
} from "@/lib/closing/closingMachine";
import { formatHoursCompact } from "@/lib/cosmos/progress";
import {
  markRewardConsumed,
  type StudyCompletionReward,
} from "@/lib/cosmos/studyCompletionReward";
import { evolutionStageLabelKey } from "@/lib/cosmos/evolutionStage";
import { todayStrJST } from "@/lib/dateUtils";
import {
  playGaugeCompleteChime,
  triggerDayCompleteConfettiLite,
} from "@/lib/feedback/dayCompleteFanfare";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useAppStore } from "@/store/useAppStore";

interface ClosingFlowProps {
  reward: StudyCompletionReward;
  onComplete: (consumed: StudyCompletionReward) => void;
}

export function ClosingFlow({ reward, onComplete }: ClosingFlowProps) {
  const { t } = useTranslation();
  const plan = useAppStore((s) => s.plan);
  const dailyRecords = useAppStore((s) => s.dailyRecords);
  const [phase, setPhase] = useState<ClosingPhase>("intro");
  const finishedRef = useRef(false);
  const rewardRef = useRef(reward);
  rewardRef.current = reward;

  const bodyName = t(`cosmos.bodies.${reward.bodyId}`);
  const afterStageName = t(
    evolutionStageLabelKey(reward.afterStage, reward.bodyId)
  );
  const gaugeAnimMs = closingGaugeAnimMs(reward.stageChanged);
  const sessionDurationLabel = formatHoursCompact(
    Math.max(0, reward.studyMinutes) * 60
  );
  // 今日の勉強時間の合計（日次記録。未反映時はプラン／今回で補う）
  const todayStudyMinutes = (() => {
    const today = todayStrJST();
    const recorded =
      dailyRecords.find((r) => r.date === today)?.studyMinutes ?? 0;
    if (recorded > 0) return recorded;
    return Math.max(plan?.studyDoneMinutes ?? 0, reward.studyMinutes);
  })();
  const todayStudyDurationLabel = formatHoursCompact(
    Math.max(0, todayStudyMinutes) * 60
  );

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onComplete(markRewardConsumed(rewardRef.current));
  };

  const advance = (from: ClosingPhase) => {
    setPhase((cur) => {
      if (cur !== from) return cur;
      return nextClosingPhase(cur);
    });
  };

  const confettiFiredRef = useRef(false);

  /** 「今日はここまで」直後に、以前の宇宙トーン紙吹雪を少しだけ1回 */
  useEffect(() => {
    if (confettiFiredRef.current) return;
    confettiFiredRef.current = true;
    triggerDayCompleteConfettiLite();
  }, []);

  useEffect(() => {
    if (phase === "done") {
      finish();
      return;
    }
    if (phase === "nextTease") return;
    if (phase === "evolution") return;
    const ms = CLOSING_PHASE_MS[phase];
    if (ms <= 0) return;
    const id = window.setTimeout(() => advance(phase), ms);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- phase-driven only
  }, [phase]);

  useEffect(() => {
    if (phase !== "result") return;
    playGaugeCompleteChime();
    emitTapFeedback("reward");
  }, [phase]);

  const showEvo =
    phase === "evolution" ||
    phase === "result" ||
    phase === "nextTease";
  const showResult = phase === "result" || phase === "nextTease";
  const showCta = phase === "nextTease";
  /** ゲージ枠は最初から確保。中身のアニメは evolution 以降 */
  const gaugeActive =
    phase === "evolution" || phase === "result" || phase === "nextTease";

  return (
    <div className="app-screen-shell cosmos-navy-bg closing-flow">
      <header className="closing-flow__header closing-flow__header--pinned">
        <p className="closing-flow__kicker v4-title-gradient">
          {t("closing.dayComplete")}
        </p>
        <div className="closing-flow__session-time">
          <p className="closing-flow__session-time-label">
            {t("closing.thisSessionStudyTime")}
          </p>
          <p className="closing-flow__session-time-value tabular-nums">
            {sessionDurationLabel}
          </p>
        </div>
      </header>

      <div className="closing-flow__scroll">
        <div className="closing-flow__inner">
          <div className="closing-flow__main-block">
            <div
              className={`closing-flow__stage${
                showEvo ? " closing-flow__stage--in" : ""
              }`}
            >
              <EarthStageTransition
                reward={reward}
                active={gaugeActive}
                animMs={gaugeAnimMs}
                onComplete={() => {
                  setPhase((cur) =>
                    cur === "evolution" ? nextClosingPhase(cur) : cur
                  );
                }}
              />
            </div>

            <div
              className={`closing-flow__gauge${
                gaugeActive ? " closing-flow__gauge--in" : ""
              }`}
              aria-hidden={!gaugeActive}
            >
              <ClosingProgressGauge
                reward={reward}
                active={gaugeActive}
                animMs={gaugeAnimMs}
              />
            </div>

            <div
              className={`closing-flow__result${
                showResult ? " closing-flow__result--in" : ""
              }`}
              aria-hidden={!showResult}
            >
              <div className="closing-flow__meta">
                <div>
                  <p className="closing-flow__meta-label">
                    {t("closing.todayVoyage")}
                  </p>
                  <p className="closing-flow__meta-value tabular-nums">
                    {todayStudyDurationLabel}
                  </p>
                </div>
                <div>
                  <p className="closing-flow__meta-label">
                    {t("closing.planetEvolution", { body: bodyName })}
                  </p>
                  <p className="closing-flow__meta-value">
                    <SunGradientText>{afterStageName}</SunGradientText>
                  </p>
                </div>
              </div>

              <div className="closing-flow__next-tease">
                {reward.nextStage != null && reward.minutesToNextStage > 0 ? (
                  <>
                    <p className="closing-flow__next-line">
                      {t("closing.nextEvolutionMins", {
                        n: reward.minutesToNextStage,
                      })}
                    </p>
                    <p className="closing-flow__effort-note">
                      {t("closing.effortConfirmed")}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="closing-flow__next-line">
                      {t("closing.completeBody")}
                    </p>
                    <p className="closing-flow__complete-hint whitespace-pre-line">
                      {t("closing.completeHint")}
                    </p>
                  </>
                )}
              </div>
            </div>

            <div
              className={`closing-flow__cta-wrap${
                showCta ? " closing-flow__cta-wrap--in" : ""
              }`}
              aria-hidden={!showCta}
            >
              <button
                type="button"
                className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base closing-flow__cta"
                disabled={!showCta}
                tabIndex={showCta ? 0 : -1}
                onClick={() => {
                  if (!showCta) return;
                  emitTapFeedback("reward");
                  setPhase("done");
                }}
              >
                {t("closing.seeYouNext")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
