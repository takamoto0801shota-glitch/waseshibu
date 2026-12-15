import assert from "node:assert/strict";
import { STUDY_SPLIT_LIVE_RAIL_MAX_VISIBLE } from "./constants";
import {
  applyCumulativeFireAts,
  clampStudySplitMinutes,
  createDefaultStudySplitRow,
  reorderStudySplitRows,
  sanitizeStudySplitRows,
  studySplitLiveRailVisible,
  studySplitLiveRows,
  studySplitTimelinePositions,
} from "./model";

assert.equal(clampStudySplitMinutes(40), 40);
assert.equal(clampStudySplitMinutes(0), 1);
assert.equal(clampStudySplitMinutes(9999), 600);

const sessionStart = Date.UTC(2026, 11, 15, 10, 0, 0);
const cleaned = sanitizeStudySplitRows(
  [
    {
      id: "a",
      durationMinutes: 40,
      fireAtMs: 0,
      kind: "study",
      subjectId: "cat-math",
      customSubject: "",
    },
    {
      id: "b",
      durationMinutes: 10,
      fireAtMs: 0,
      kind: "break",
      subjectId: "should-clear",
      customSubject: "ignored",
    },
    {
      id: "c",
      durationMinutes: 30,
      fireAtMs: 0,
      kind: "study",
      subjectId: null,
      customSubject: " 物理 ",
    },
  ],
  sessionStart
);

assert.equal(cleaned.length, 3);
assert.equal(cleaned[0]?.id, "a");
assert.equal(cleaned[0]?.fireAtMs, sessionStart);
assert.equal(cleaned[1]?.id, "b");
assert.equal(cleaned[1]?.kind, "break");
assert.equal(cleaned[1]?.subjectId, null);
assert.equal(cleaned[1]?.customSubject, "");
assert.equal(cleaned[1]?.fireAtMs, sessionStart + 40 * 60_000);
assert.equal(cleaned[2]?.customSubject, "物理");
assert.equal(cleaned[2]?.fireAtMs, sessionStart + 50 * 60_000);

const reordered = applyCumulativeFireAts(
  reorderStudySplitRows(cleaned, 0, 2),
  sessionStart
);
assert.equal(reordered[0]?.id, "b");
assert.equal(reordered[0]?.fireAtMs, sessionStart);
assert.equal(reordered[1]?.id, "c");
assert.equal(reordered[1]?.fireAtMs, sessionStart + 10 * 60_000);
assert.equal(reordered[2]?.id, "a");
assert.equal(reordered[2]?.fireAtMs, sessionStart + 40 * 60_000);

const breakRow = createDefaultStudySplitRow(10, "break", sessionStart);
assert.equal(breakRow.kind, "break");
assert.equal(breakRow.durationMinutes, 10);

const one = studySplitTimelinePositions([
  {
    id: "1",
    durationMinutes: 40,
    fireAtMs: sessionStart,
    kind: "study",
    subjectId: null,
    customSubject: "",
  },
]);
assert.equal(one.length, 1);
assert.ok((one[0] ?? 0) > 0 && (one[0] ?? 0) < 1);

const liveRows = sanitizeStudySplitRows(
  [
    {
      id: "l1",
      durationMinutes: 40,
      fireAtMs: 0,
      kind: "study",
      subjectId: "math",
      customSubject: "",
    },
    {
      id: "l2",
      durationMinutes: 10,
      fireAtMs: 0,
      kind: "break",
      subjectId: null,
      customSubject: "",
    },
  ],
  sessionStart
);
const midFirst = studySplitLiveRows(
  liveRows,
  sessionStart + 10 * 60_000
);
assert.equal(midFirst[0]?.phase, "active");
assert.equal(midFirst[0]?.minutesRemainingToDo, 30);
assert.equal(midFirst[0]?.minutesUntilStart, 0);
assert.equal(midFirst[1]?.phase, "upcoming");
assert.equal(midFirst[1]?.minutesUntilStart, 30);
assert.equal(midFirst[1]?.minutesRemainingToDo, 10);

const afterFirst = studySplitLiveRows(
  liveRows,
  sessionStart + 40 * 60_000
);
assert.equal(afterFirst[0]?.phase, "done");
assert.equal(afterFirst[1]?.phase, "active");
assert.equal(afterFirst[1]?.minutesRemainingToDo, 10);

const manyLive = sanitizeStudySplitRows(
  [
    {
      id: "m1",
      durationMinutes: 20,
      fireAtMs: 0,
      kind: "study",
      subjectId: "math",
      customSubject: "",
    },
    {
      id: "m2",
      durationMinutes: 10,
      fireAtMs: 0,
      kind: "break",
      subjectId: null,
      customSubject: "",
    },
    {
      id: "m3",
      durationMinutes: 30,
      fireAtMs: 0,
      kind: "study",
      subjectId: "eng",
      customSubject: "",
    },
    {
      id: "m4",
      durationMinutes: 15,
      fireAtMs: 0,
      kind: "study",
      subjectId: "sci",
      customSubject: "",
    },
  ],
  sessionStart
);
assert.equal(STUDY_SPLIT_LIVE_RAIL_MAX_VISIBLE, 2);
const visibleTop = studySplitLiveRailVisible(manyLive, sessionStart);
assert.equal(visibleTop.length, 2);
assert.equal(visibleTop[0]?.row.id, "m1");
assert.equal(visibleTop[0]?.phase, "active");
assert.equal(visibleTop[1]?.row.id, "m2");
assert.equal(visibleTop[1]?.phase, "upcoming");

const visibleAfterDone = studySplitLiveRailVisible(
  manyLive,
  sessionStart + 20 * 60_000
);
assert.equal(visibleAfterDone.length, 2);
assert.equal(visibleAfterDone[0]?.row.id, "m2");
assert.equal(visibleAfterDone[1]?.row.id, "m3");

console.log("studySplit/model.test.ts ok");
