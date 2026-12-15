/**
 * Session result summary smoke (no Push).
 * Run: npx tsx scripts/test-session-result-summary.mjs
 */
import assert from "node:assert/strict";
import { buildSessionResultSummary } from "../src/lib/sessionResultSummary.ts";

const today = new Date();
const y = today.getFullYear();
const m = String(today.getMonth() + 1).padStart(2, "0");
const d = String(today.getDate()).padStart(2, "0");
const todayStr = `${y}-${m}-${d}`;

const summary = buildSessionResultSummary({
  studyMinutes: 25.7,
  dailyRecords: [
    { date: todayStr, studyMinutes: 25, unlockedMinutes: 0, desireLabel: "" },
  ],
  testDate: null,
});

assert.equal(summary.studyMinutes, 25);
assert.ok(summary.streakDays >= 1);
assert.equal(summary.daysUntilTest, null);
assert.ok(summary.weekStudyDays >= 1);

const withTest = buildSessionResultSummary({
  studyMinutes: 10,
  dailyRecords: [],
  testDate: "2099-01-01",
});
assert.ok(withTest.daysUntilTest != null && withTest.daysUntilTest > 0);

console.log("ok: sessionResultSummary smoke");
