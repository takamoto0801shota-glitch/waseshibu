import assert from "node:assert/strict";
import {
  clampStudySplitMinutes,
  minutesFromFireAt,
  refreshStudySplitRowsForDisplay,
  sanitizeStudySplitRows,
  studySplitTimelinePositions,
} from "./model";

assert.equal(clampStudySplitMinutes(40), 40);
assert.equal(clampStudySplitMinutes(0), 1);
assert.equal(clampStudySplitMinutes(9999), 600);

const now = Date.UTC(2026, 11, 15, 10, 0, 0);
const cleaned = sanitizeStudySplitRows(
  [
    {
      id: "b",
      minutesFromNow: 80,
      fireAtMs: 0,
      subjectId: null,
      customSubject: " 物理 ",
    },
    {
      id: "a",
      minutesFromNow: 40,
      fireAtMs: 0,
      subjectId: "cat-math",
      customSubject: "",
    },
  ],
  now
);
assert.equal(cleaned.length, 2);
assert.equal(cleaned[0]?.id, "a");
assert.equal(cleaned[0]?.fireAtMs, now + 40 * 60_000);
assert.equal(cleaned[1]?.customSubject, "物理");

const later = now + 10 * 60_000;
const refreshed = refreshStudySplitRowsForDisplay(cleaned, later);
assert.equal(refreshed[0]?.minutesFromNow, minutesFromFireAt(cleaned[0]!.fireAtMs, later));
assert.equal(refreshed[0]?.minutesFromNow, 30);

const one = studySplitTimelinePositions([
  {
    id: "1",
    minutesFromNow: 40,
    fireAtMs: now + 40 * 60_000,
    subjectId: null,
    customSubject: "",
  },
]);
assert.equal(one.length, 1);
assert.ok((one[0] ?? 0) > 0 && (one[0] ?? 0) < 1);

console.log("studySplit/model.test.ts ok");
