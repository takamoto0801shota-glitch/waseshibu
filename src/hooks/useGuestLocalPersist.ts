"use client";

import { useEffect } from "react";
import { isGuestModeActive } from "@/lib/guestMode";
import {
  pickGuestLocalSnapshotFromStore,
  saveGuestLocalSnapshot,
} from "@/lib/guestLocalState";
import { useAppStore } from "@/store/useAppStore";

/** ゲスト: 端末 localStorage へ予約・テスト日・始めた記録を同期 */
export function useGuestLocalPersist(isGuest: boolean) {
  useEffect(() => {
    if (!isGuest && !isGuestModeActive()) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useAppStore.subscribe((state, prev) => {
      if (
        state.profile.testDate === prev.profile.testDate &&
        state.studyPickup === prev.studyPickup &&
        state.studyPickupAwaitingContinue ===
          prev.studyPickupAwaitingContinue &&
        state.studyStarts === prev.studyStarts &&
        state.studyPickupTasks === prev.studyPickupTasks
      ) {
        return;
      }
      if (timer != null) clearTimeout(timer);
      timer = setTimeout(() => {
        saveGuestLocalSnapshot(pickGuestLocalSnapshotFromStore());
      }, 300);
    });
    return () => {
      if (timer != null) clearTimeout(timer);
      unsub();
    };
  }, [isGuest]);
}