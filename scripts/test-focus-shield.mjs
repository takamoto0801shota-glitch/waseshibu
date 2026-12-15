/**
 * Focus shield hold-back smoke (no Push).
 * Run: npx tsx scripts/test-focus-shield.mjs
 */
import assert from "node:assert/strict";
import { shouldOfferFocusHoldback } from "../src/lib/focusShield.ts";

assert.equal(
  shouldOfferFocusHoldback({
    isRunning: false,
    studyTimerEnded: false,
    isTimerMode: false,
    elapsedSeconds: 120,
    timerRemainingSeconds: null,
  }),
  false
);

assert.equal(
  shouldOfferFocusHoldback({
    isRunning: true,
    studyTimerEnded: true,
    isTimerMode: true,
    elapsedSeconds: 600,
    timerRemainingSeconds: 0,
  }),
  false
);

assert.equal(
  shouldOfferFocusHoldback({
    isRunning: true,
    studyTimerEnded: false,
    isTimerMode: false,
    elapsedSeconds: 30,
    timerRemainingSeconds: null,
  }),
  false,
  "too early (<60s)"
);

assert.equal(
  shouldOfferFocusHoldback({
    isRunning: true,
    studyTimerEnded: false,
    isTimerMode: false,
    elapsedSeconds: 3 * 60,
    timerRemainingSeconds: null,
  }),
  true,
  "elapsed early exit"
);

assert.equal(
  shouldOfferFocusHoldback({
    isRunning: true,
    studyTimerEnded: false,
    isTimerMode: false,
    elapsedSeconds: 20 * 60,
    timerRemainingSeconds: null,
  }),
  false,
  "long elapsed: no holdback"
);

assert.equal(
  shouldOfferFocusHoldback({
    isRunning: true,
    studyTimerEnded: false,
    isTimerMode: true,
    elapsedSeconds: 120,
    timerRemainingSeconds: 90,
  }),
  true,
  "timer with time left"
);

assert.equal(
  shouldOfferFocusHoldback({
    isRunning: true,
    studyTimerEnded: false,
    isTimerMode: true,
    elapsedSeconds: 120,
    timerRemainingSeconds: 10,
  }),
  false,
  "timer almost done"
);

console.log("ok: focusShield smoke");
