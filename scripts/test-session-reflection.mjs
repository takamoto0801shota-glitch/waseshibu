/**
 * Slice 1: sessionReflection normalize / merge smoke (no Push).
 * Run: npx tsx scripts/test-session-reflection.mjs
 */
import assert from "node:assert/strict";
import {
  clampSessionNote,
  isSessionOutcome,
  mergeSessionReflectionsPreferNewest,
  normalizeSessionReflection,
} from "../src/lib/sessionReflection.ts";

assert.equal(isSessionOutcome("done"), true);
assert.equal(isSessionOutcome("partial"), true);
assert.equal(isSessionOutcome("missed"), true);
assert.equal(isSessionOutcome("nope"), false);

assert.equal(clampSessionNote("  hi  "), "hi");
assert.equal(clampSessionNote("x".repeat(200)).length, 120);

const a = normalizeSessionReflection({
  id: "1",
  date: "2026-12-15",
  recordedAt: "2026-12-15T10:00:00.000Z",
  outcome: "done",
  note: "ok",
  studyMinutes: 25,
});
assert.ok(a);
assert.equal(a.outcome, "done");

const older = {
  id: "1",
  date: "2026-12-15",
  recordedAt: "2026-12-15T09:00:00.000Z",
  outcome: "missed",
  note: "",
  studyMinutes: 10,
};
const newer = {
  id: "1",
  date: "2026-12-15",
  recordedAt: "2026-12-15T11:00:00.000Z",
  outcome: "partial",
  note: "later",
  studyMinutes: 12,
};
const merged = mergeSessionReflectionsPreferNewest([older], [newer]);
assert.equal(merged.length, 1);
assert.equal(merged[0].outcome, "partial");
assert.equal(merged[0].note, "later");

console.log("ok: sessionReflection smoke");
