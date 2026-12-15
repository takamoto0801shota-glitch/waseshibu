/**
 * Slice 2: retention tone / streak helpers smoke.
 * Run: npx tsx scripts/test-retention-tone.mjs
 */
import assert from "node:assert/strict";
import {
  computeStreakDays,
  countStudyDaysInLastWeek,
  daysSinceLastStudy,
  resolveRetentionTone,
} from "../src/lib/streak.ts";

const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
}).format(new Date());

function ymdOffset(days) {
  const [y, m, d] = today.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

assert.equal(resolveRetentionTone([]), "empty");
assert.equal(
  resolveRetentionTone([
    { date: today, studyMinutes: 20, unlockedMinutes: 0, desireLabel: "x" },
  ]),
  "done_today"
);
assert.equal(
  resolveRetentionTone([
    {
      date: ymdOffset(-1),
      studyMinutes: 15,
      unlockedMinutes: 0,
      desireLabel: "x",
    },
  ]),
  "streak_open"
);
assert.equal(
  resolveRetentionTone([
    {
      date: ymdOffset(-3),
      studyMinutes: 10,
      unlockedMinutes: 0,
      desireLabel: "x",
    },
  ]),
  "returning"
);

assert.equal(
  computeStreakDays([
    { date: today, studyMinutes: 10, unlockedMinutes: 0, desireLabel: "x" },
    {
      date: ymdOffset(-1),
      studyMinutes: 10,
      unlockedMinutes: 0,
      desireLabel: "x",
    },
  ]),
  2
);
assert.equal(
  daysSinceLastStudy([
    {
      date: ymdOffset(-4),
      studyMinutes: 5,
      unlockedMinutes: 0,
      desireLabel: "x",
    },
  ]),
  4
);
assert.ok(countStudyDaysInLastWeek([
  { date: today, studyMinutes: 5, unlockedMinutes: 0, desireLabel: "x" },
  {
    date: ymdOffset(-2),
    studyMinutes: 5,
    unlockedMinutes: 0,
    desireLabel: "x",
  },
]) >= 2);

console.log("ok: retention tone smoke");
