import assert from "node:assert/strict";
import {
  applyCumulativeFireAts,
  clampStudySplitMinutes,
  createDefaultStudySplitRow,
  reorderStudySplitRows,
  sanitizeStudySplitRows,
  shiftStudySplitGap,
  studySplitGapDeltaFromDragPx,
  applyStudySplitEndToRows,
  studySplitDerivedEndMs,
  studySplitNominalStartMs,
  studySplitTotalDurationMinutes,
  studySplitTotalGapMinutes,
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

// --- 空き時間（gapBeforeMinutes）---
const gapRows = sanitizeStudySplitRows(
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
assert.equal(gapRows[0]?.fireAtMs, sessionStart + 5 * 60_000);
assert.equal(gapRows[1]?.fireAtMs, sessionStart + (5 + 40 + 15) * 60_000);
assert.equal(gapRows[2]?.fireAtMs, sessionStart + (5 + 40 + 15 + 10) * 60_000);
assert.equal(gapRows[2]?.gapBeforeMinutes, 0);

// 範囲外・不正値は丸める
const clampedGap = sanitizeStudySplitRows(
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
    {
      id: "c2",
      durationMinutes: 10,
      gapBeforeMinutes: -5,
      fireAtMs: 0,
      kind: "study",
      subjectId: null,
      customSubject: "",
    },
  ],
  sessionStart
);
assert.equal(clampedGap[0]?.gapBeforeMinutes, 60);
assert.equal(clampedGap[1]?.gapBeforeMinutes, 0);

// 入れ替えても空きは「位置」に残る
const swapped = reorderStudySplitRows(gapRows, 0, 1);
assert.equal(swapped[0]?.id, "g2");
assert.equal(swapped[0]?.gapBeforeMinutes, 5);
assert.equal(swapped[1]?.id, "g1");
assert.equal(swapped[1]?.gapBeforeMinutes, 15);

// 微調整: 後ろへずらす／前へ戻す（0 未満にならない）
const later = shiftStudySplitGap(gapRows, 2, 7);
assert.equal(later[2]?.gapBeforeMinutes, 7);
const refreshed = applyCumulativeFireAts(later, sessionStart);
assert.equal(
  refreshed[2]?.fireAtMs,
  (gapRows[2]?.fireAtMs ?? 0) + 7 * 60_000
);
const earlier = shiftStudySplitGap(later, 2, -100);
assert.equal(earlier[2]?.gapBeforeMinutes, 0);
assert.equal(shiftStudySplitGap(gapRows, 2, 0), gapRows);

// 全体合計の上限（90分）
const big = shiftStudySplitGap(gapRows, 2, 60);
assert.equal(big[2]?.gapBeforeMinutes, 60);
assert.equal(studySplitTotalGapMinutes(big), 80);
const capped = shiftStudySplitGap(big, 0, 50);
assert.equal(capped[0]?.gapBeforeMinutes, 15);
assert.equal(studySplitTotalGapMinutes(capped), 90);

// ドラッグ量→分（不感帯 10px、2px/分）
assert.equal(studySplitGapDeltaFromDragPx(0), 0);
assert.equal(studySplitGapDeltaFromDragPx(9), 0);
assert.equal(studySplitGapDeltaFromDragPx(-10), 0);
assert.equal(studySplitGapDeltaFromDragPx(30), 10);
assert.equal(studySplitGapDeltaFromDragPx(-30), -10);

// 表示開始時刻は空きを無視して長さだけ積む
const nominal = studySplitNominalStartMs(gapRows, sessionStart);
assert.deepEqual(nominal, [
  sessionStart,
  sessionStart + 40 * 60_000,
  sessionStart + 50 * 60_000,
]);
assert.deepEqual(studySplitNominalStartMs([], sessionStart), []);

// 終わり時刻 = start + 合計分数（gap 無視）— gapRows は 40+10+20
assert.equal(studySplitTotalDurationMinutes(gapRows), 70);
assert.equal(
  studySplitDerivedEndMs(gapRows, sessionStart),
  sessionStart + 70 * 60_000
);
assert.equal(studySplitDerivedEndMs([], sessionStart), sessionStart);

// 手動終わり: 伸ばす→末尾バーに加算 / 縮める→末尾から削る / 終了<開始は最低へ
const stretched = applyStudySplitEndToRows(
  gapRows,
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
  gapRows,
  sessionStart,
  sessionStart - 60_000
);
assert.equal(
  studySplitTotalDurationMinutes(clampedEnd),
  gapRows.length * 1
);
assert.deepEqual(applyStudySplitEndToRows([], sessionStart, sessionStart + 30 * 60_000), []);

// 空き中は「あと◯分で」が空き分を含む
const inGap = studySplitLiveRows(gapRows, sessionStart + 60_000);
assert.equal(inGap[0]?.phase, "upcoming");
assert.equal(inGap[0]?.minutesUntilStart, 4);

console.log("studySplit/model.test.ts ok");
