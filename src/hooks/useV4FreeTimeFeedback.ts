"use client";

import { useEffect, useRef } from "react";
import { emitV4Event } from "@/lib/feedback/emitV4Event";

/** 自由時間カウントダウンの残り時間イベント */
export function useV4FreeTimeFeedback(
  remainingSeconds: number,
  isRunning: boolean,
  blockId?: string
): void {
  const lastMinuteFired = useRef(false);
  const lastTenFired = useRef(false);
  const completeFired = useRef(false);
  const blockRef = useRef(blockId);

  useEffect(() => {
    if (blockId && blockRef.current !== blockId) {
      blockRef.current = blockId;
      lastMinuteFired.current = false;
      lastTenFired.current = false;
      completeFired.current = false;
    }
  }, [blockId]);

  useEffect(() => {
    if (isRunning && remainingSeconds <= 60 && remainingSeconds > 10 && !lastMinuteFired.current) {
      lastMinuteFired.current = true;
      emitV4Event("free_time_last_minute");
    }

    if (isRunning && remainingSeconds <= 10 && remainingSeconds > 0 && !lastTenFired.current) {
      lastTenFired.current = true;
      emitV4Event("free_time_last_ten");
    }

    if (remainingSeconds === 0 && !completeFired.current) {
      completeFired.current = true;
      emitV4Event("free_time_complete");
    }
  }, [remainingSeconds, isRunning]);
}
