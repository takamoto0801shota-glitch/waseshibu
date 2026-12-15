/**
 * Focus shield: soft hold-back when ending a focus session early.
 * UI-only — does not touch Push schedule/cancel paths.
 */

export const FOCUS_SHIELD_MIN_ELAPSED_SEC = 60;
/** Offer hold-back if under this many elapsed minutes (elapsed mode). */
export const FOCUS_SHIELD_EARLY_ELAPSED_MIN = 8;

export type FocusHoldbackInput = {
  isRunning: boolean;
  studyTimerEnded: boolean;
  isTimerMode: boolean;
  elapsedSeconds: number;
  timerRemainingSeconds: number | null;
};

/** True when ending now would cut short an active focus stretch. */
export function shouldOfferFocusHoldback(input: FocusHoldbackInput): boolean {
  if (!input.isRunning) return false;
  if (input.studyTimerEnded) return false;
  if (input.elapsedSeconds < FOCUS_SHIELD_MIN_ELAPSED_SEC) return false;

  if (input.isTimerMode) {
    const remaining = input.timerRemainingSeconds ?? 0;
    // Still has meaningful time left on the countdown
    return remaining >= 30;
  }

  return (
    input.elapsedSeconds < FOCUS_SHIELD_EARLY_ELAPSED_MIN * 60
  );
}
