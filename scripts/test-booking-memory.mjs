/**
 * Slice 3: studyBookingMemory normalize / suggest smoke (no Push).
 * Run: npx tsx scripts/test-booking-memory.mjs
 */
import assert from "node:assert/strict";
import {
  buildStudyBookingMemory,
  formatMemoryClockLabel,
  memoryHasSuggestableTasks,
  mergeStudyBookingMemoryPreferNewest,
  normalizeStudyBookingMemory,
  resolveSuggestedClock,
  resolveSuggestedTasks,
} from "../src/lib/studyBookingMemory.ts";

assert.deepEqual(resolveSuggestedClock(null), {
  hour: 19,
  minute: 0,
  fromMemory: false,
});

const mem = buildStudyBookingMemory({
  hour: 21,
  minute: 30,
  tasks: [
    { subjectId: "math", text: "ドリル p12" },
    { subjectId: null, text: "" },
    { subjectId: null, text: "" },
  ],
  now: new Date("2026-12-15T10:00:00.000Z"),
});

assert.equal(mem.hour, 21);
assert.equal(mem.minute, 30);
assert.equal(formatMemoryClockLabel(mem), "21:30");
assert.equal(memoryHasSuggestableTasks(mem), true);

const clock = resolveSuggestedClock(mem);
assert.equal(clock.fromMemory, true);
assert.equal(clock.hour, 21);
assert.equal(clock.minute, 30);

const suggested = resolveSuggestedTasks(mem, [
  { subjectId: null, text: "" },
  { subjectId: null, text: "" },
  { subjectId: null, text: "" },
]);
assert.ok(suggested);
assert.equal(suggested[0].subjectId, "math");
assert.equal(suggested[0].text, "ドリル p12");

assert.equal(
  resolveSuggestedTasks(mem, [
    { subjectId: "english", text: "単語" },
    { subjectId: null, text: "" },
    { subjectId: null, text: "" },
  ]),
  null
);

const older = normalizeStudyBookingMemory({
  ...mem,
  updatedAt: "2026-12-14T10:00:00.000Z",
  hour: 18,
});
const newer = normalizeStudyBookingMemory({
  ...mem,
  updatedAt: "2026-12-15T12:00:00.000Z",
  hour: 20,
});
const merged = mergeStudyBookingMemoryPreferNewest(older, newer);
assert.equal(merged?.hour, 20);

assert.equal(normalizeStudyBookingMemory({ hour: 9 }), null);

console.log("test-booking-memory: ok");
