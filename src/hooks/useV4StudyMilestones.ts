"use client";

import { useEffect, useRef } from "react";
import { emitV4Event } from "@/lib/feedback/emitV4Event";
import {
  STUDY_MILESTONE_MINUTES,
  type StudyMilestoneMinutes,
} from "@/lib/v4Events";

/** 勉強経過タイマーのマイルストーンを検知してイベント発火 */
export function useV4StudyMilestones(elapsedSeconds: number): void {
  const firedRef = useRef<Set<StudyMilestoneMinutes>>(new Set());

  useEffect(() => {
    const elapsedMinutes = Math.floor(elapsedSeconds / 60);

    for (const milestone of STUDY_MILESTONE_MINUTES) {
      if (
        elapsedMinutes >= milestone &&
        !firedRef.current.has(milestone)
      ) {
        firedRef.current.add(milestone);
        emitV4Event("study_milestone", { milestoneMinutes: milestone });
      }
    }
  }, [elapsedSeconds]);
}
