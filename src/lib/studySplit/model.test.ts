import assert from "node:assert/strict";
import {
  applyCumulativeFireAts,
  clampStudySplitMinutes,
  createDefaultStudySplitRow,
  createEmptyOpenStudySplitSeed,
  effectiveStudySplitMinutes,
  isStudySplitMinutesUnset,
  prefillStudySplitSubjectFromPickupTasks,
  reorderStudySplitRows,
  sanitizeStudySplitRows,
  applyStudySplitEndToRows,
  studySplitDerivedEndMs,
  studySplitNominalStartMs,
  studySplitTotalDurationMinutes,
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

// 追加直後はデフォルト 40/10 なし（未入力 = 0）
const emptySeed = createDefaultStudySplitRow(0, "study", sessionStart);
assert.equal(emptySeed.durationMinutes, 0);
assert.equal(isStudySplitMinutesUnset(emptySeed.durationMinutes), true);
assert.equal(effectiveStudySplitMinutes(0), 0);
const defaultCtor = createDefaultStudySplitRow();
assert.equal(defaultCtor.durationMinutes, 0);
assert.equal(defaultCtor.kind, "study");

// 空オープン: 勉強内容の先頭教科を先入れ（分数は未入力のまま）
const seededFromTasks = createEmptyOpenStudySplitSeed(sessionStart, [
  { subjectId: null },
  { subjectId: "math" },
  { subjectId: "english" },
]);
assert.equal(seededFromTasks.kind, "study");
assert.equal(seededFromTasks.durationMinutes, 0);
assert.equal(isStudySplitMinutesUnset(seededFromTasks.durationMinutes), true);
assert.equal(seededFromTasks.subjectId, "math");
assert.equal(seededFromTasks.customSubject, "");
const seededEmpty = createEmptyOpenStudySplitSeed(sessionStart, [
  { subjectId: null },
  { subjectId: "" },
]);
assert.equal(seededEmpty.subjectId, null);
assert.equal(
  prefillStudySplitSubjectFromPickupTasks(breakRow, [{ subjectId: "math" }])
    .subjectId,
  null
);

// 未入力は時計に足さない／sanitize では落とす
assert.equal(
  studySplitTotalDurationMinutes([
    emptySeed,
    createDefaultStudySplitRow(20, "break", sessionStart),
  ]),
  20
);
const droppedUnset = sanitizeStudySplitRows(
  [emptySeed, createDefaultStudySplitRow(25, "study", sessionStart)],
  sessionStart
);
assert.equal(droppedUnset.length, 1);
assert.equal(droppedUnset[0]?.durationMinutes, 25);

// 終わり連動は未入力を先に埋める
const filledByEnd = applyStudySplitEndToRows(
  [emptySeed],
  sessionStart,
  sessionStart + 40 * 60_000
);
assert.equal(filledByEnd[0]?.durationMinutes, 40);
assert.equal(studySplitTotalDurationMinutes(filledByEnd), 40);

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

// --- 旧 gap は無視して常に 0（空き調整廃止）---
const planRows = sanitizeStudySplitRows(
  [
    {
      id: "g1",
      durationMinutes: 40,
      gapBeforeMinutes: 5,
      fireAtMs: 0,
      kind: "study",
      subjectId: "math",
      customSubject: "",
    },
    {
      id: "g2",
      durationMinutes: 10,
      gapBeforeMinutes: 15,
      fireAtMs: 0,
      kind: "break",
      subjectId: null,
      customSubject: "",
    },
    {
      id: "g3",
      durationMinutes: 20,
      fireAtMs: 0,
      kind: "study",
      subjectId: null,
      customSubject: "x",
    },
  ],
  sessionStart
);
assert.equal(planRows[0]?.fireAtMs, sessionStart);
assert.equal(planRows[1]?.fireAtMs, sessionStart + 40 * 60_000);
assert.equal(planRows[2]?.fireAtMs, sessionStart + 50 * 60_000);
assert.equal(planRows[0]?.gapBeforeMinutes, 0);
assert.equal(planRows[1]?.gapBeforeMinutes, 0);
assert.equal(planRows[2]?.gapBeforeMinutes, 0);

const strippedGap = sanitizeStudySplitRows(
  [
    {
      id: "c1",
      durationMinutes: 10,
      gapBeforeMinutes: 9999,
      fireAtMs: 0,
      kind: "study",
      subjectId: null,
      customSubject: "",
    },
  ],
  sessionStart
);
assert.equal(strippedGap[0]?.gapBeforeMinutes, 0);
assert.equal(strippedGap[0]?.fireAtMs, sessionStart);

// 入れ替えは順序だけ（gap は常に 0）
const swapped = reorderStudySplitRows(planRows, 0, 1);
assert.equal(swapped[0]?.id, "g2");
assert.equal(swapped[1]?.id, "g1");
assert.equal(swapped[0]?.gapBeforeMinutes ?? 0, 0);

// 表示開始時刻は長さだけ積む
const nominal = studySplitNominalStartMs(planRows, sessionStart);
assert.deepEqual(nominal, [
  sessionStart,
  sessionStart + 40 * 60_000,
  sessionStart + 50 * 60_000,
]);
assert.deepEqual(studySplitNominalStartMs([], sessionStart), []);

// 終わり時刻 = start + 合計分数 — planRows は 40+10+20
assert.equal(studySplitTotalDurationMinutes(planRows), 70);
assert.equal(
  studySplitDerivedEndMs(planRows, sessionStart),
  sessionStart + 70 * 60_000
);
assert.equal(studySplitDerivedEndMs([], sessionStart), sessionStart);

// 手動終わり: 伸ばす→末尾バーに加算 / 縮める→末尾から削る / 終了<開始は最低へ
const stretched = applyStudySplitEndToRows(
  planRows,
  sessionStart,
  sessionStart + 85 * 60_000
);
assert.equal(studySplitTotalDurationMinutes(stretched), 85);
assert.equal(stretched[2]?.durationMinutes, 35);
const shrunk = applyStudySplitEndToRows(
  stretched,
  sessionStart,
  sessionStart + 42 * 60_000
);
assert.equal(studySplitTotalDurationMinutes(shrunk), 42);
assert.equal(shrunk[2]?.durationMinutes, 1);
assert.equal(shrunk[1]?.durationMinutes, 1);
assert.equal(shrunk[0]?.durationMinutes, 40);
const clampedEnd = applyStudySplitEndToRows(
  planRows,
  sessionStart,
  sessionStart - 60_000
);
assert.equal(
  studySplitTotalDurationMinutes(clampedEnd),
  planRows.length * 1
);
assert.deepEqual(applyStudySplitEndToRows([], sessionStart, sessionStart + 30 * 60_000), []);

// gap 廃止後、開始直後は先頭が active
const justStarted = studySplitLiveRows(planRows, sessionStart + 60_000);
assert.equal(justStarted[0]?.phase, "active");
assert.equal(justStarted[0]?.minutesUntilStart, 0);

console.log("studySplit/model.test.ts ok");
