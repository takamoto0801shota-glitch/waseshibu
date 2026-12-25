/**
 * 勉強開始前ラダー時刻の回帰テスト。
 * 実行: npx tsx scripts/test-ladder-timing.ts
 */
import assert from "node:assert/strict";
import { listSchedulableBreakLadderFires } from "../src/lib/notifications/breakStartLadderPlan";
import {
  expectedPrimaryOffsetsMs,
  listSchedulableStudyStartLadderFires,
  STUDY_START_LADDER_STEPS,
} from "../src/lib/notifications/studyStartLadderPlan";
import {
  LADDER_30S_OFFSET_MS,
  LADDER_3MIN_OFFSET_MS,
  LADDER_5MIN_OFFSET_MS,
  LADDER_SHORT_3MIN_OFFSET_MS,
  LADDER_SHORT_5MIN_OFFSET_MS,
  LADDER_STEP_BACKUP_OFFSET_MS,
} from "../src/lib/notifications/leadWarningTiming";

const T = Date.parse("2030-01-01T12:00:00.000Z");
const nowFar = T - 20 * 60_000;

{
  const offsets = expectedPrimaryOffsetsMs(false);
  assert.deepEqual(offsets, [
    LADDER_5MIN_OFFSET_MS,
    LADDER_3MIN_OFFSET_MS,
    LADDER_30S_OFFSET_MS,
    0,
  ]);
}

{
  const offsets = expectedPrimaryOffsetsMs(true);
  assert.deepEqual(offsets, [
    LADDER_SHORT_5MIN_OFFSET_MS,
    LADDER_SHORT_3MIN_OFFSET_MS,
    LADDER_30S_OFFSET_MS,
    0,
  ]);
}

assert.equal(
  STUDY_START_LADDER_STEPS.some((s) => (s.slot as string) === "1min"),
  false,
  "旧1分半枠スロットは計画に載せない"
);

{
  const fires = listSchedulableStudyStartLadderFires(T, {
    shortFreeTime: false,
    now: nowFar,
  });
  assert.deepEqual(
    fires.map((f) => f.slot),
    ["5min", "3min", "30s", "start"]
  );

  const three = fires.find((f) => f.slot === "3min")!;
  assert.equal(three.fires.primary, T - LADDER_3MIN_OFFSET_MS);
  assert.equal(
    three.fires.soft,
    three.fires.primary + LADDER_STEP_BACKUP_OFFSET_MS
  );
  assert.equal(three.fires.softBackup, null);

  const start = fires.find((f) => f.slot === "start")!;
  assert.equal(start.fires.primary, T);
  assert.equal(
    start.fires.soft,
    start.fires.primary + LADDER_STEP_BACKUP_OFFSET_MS
  );
  // soft_backup(+14s) と旧延長推奨(T+14s)は出さない
  assert.equal(start.fires.softBackup, null);
  assert.equal(start.def.withSoftBackup, false);
  assert.equal(start.def.withBackup, false);
}

{
  const fires = listSchedulableStudyStartLadderFires(T, {
    shortFreeTime: true,
    now: nowFar,
  });
  assert.deepEqual(
    fires.map((f) => f.slot),
    ["5min", "3min", "30s", "start"]
  );
  assert.equal(
    fires.find((f) => f.slot === "5min")!.fires.primary,
    T - LADDER_SHORT_5MIN_OFFSET_MS
  );
  assert.equal(
    fires.find((f) => f.slot === "3min")!.fires.primary,
    T - LADDER_SHORT_3MIN_OFFSET_MS
  );
}

{
  const fires = listSchedulableBreakLadderFires(T, { now: nowFar });
  assert.deepEqual(
    fires.map((f) => f.slot),
    ["5min", "30s", "start"],
    "休憩は3分枠なし"
  );
  assert.equal(
    fires.find((f) => f.slot === "5min")!.fires.primary,
    T - LADDER_SHORT_5MIN_OFFSET_MS,
    "休憩5分枠は常に T−3:30"
  );
  const five = fires.find((f) => f.slot === "5min")!;
  assert.equal(
    five.fires.backup,
    five.fires.primary + LADDER_STEP_BACKUP_OFFSET_MS
  );
}

console.log("ok: ladder timing (no 1.5min slot)");
