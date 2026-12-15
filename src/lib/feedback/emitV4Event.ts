import { triggerConfetti } from "@/lib/feedback/confetti";
import { triggerHaptic } from "@/lib/feedback/haptic";
import {
  V4_EVENT_CONFIG,
  type V4EventId,
  type V4EventPayload,
} from "@/lib/v4Events";
import { useFeedbackStore } from "@/store/useFeedbackStore";

export function emitV4Event(event: V4EventId, _payload?: V4EventPayload): void {
  const config = V4_EVENT_CONFIG[event];
  const store = useFeedbackStore.getState();

  if (config.haptic !== "none") {
    triggerHaptic(config.haptic);
  }

  if (config.celebration !== "none") {
    triggerConfetti(config.celebration);
  }

  if (config.ritualFlash) {
    store.setRitualFlash(true);
  }
}

/** ボタンタップ時の軽い触覚フィードバック */
export function emitTapFeedback(
  variant: "light" | "study" | "reward" = "light"
): void {
  if (variant === "reward") {
    triggerHaptic("success");
    return;
  }
  triggerHaptic("light");
}
