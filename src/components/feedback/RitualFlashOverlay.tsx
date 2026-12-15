"use client";

import { useFeedbackStore } from "@/store/useFeedbackStore";

export function RitualFlashOverlay() {
  const active = useFeedbackStore((s) => s.ritualFlash);
  if (!active) return null;

  return (
    <div
      className="fixed inset-0 z-[90] pointer-events-none v4-ritual-flash"
      aria-hidden
    />
  );
}
