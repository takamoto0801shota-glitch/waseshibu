import assert from "node:assert/strict";
import {
  formatStudySplitTimeInput,
  parseStudySplitTimeInput,
} from "./clockLabel";

const anchor = new Date(2026, 11, 18, 14, 30, 0, 0).getTime();

assert.equal(formatStudySplitTimeInput(anchor), "14:30");

const parsed = parseStudySplitTimeInput("09:05", anchor);
assert.ok(parsed != null);
const d = new Date(parsed!);
assert.equal(d.getFullYear(), 2026);
assert.equal(d.getMonth(), 11);
assert.equal(d.getDate(), 18);
assert.equal(d.getHours(), 9);
assert.equal(d.getMinutes(), 5);

assert.equal(parseStudySplitTimeInput("25:00", anchor), null);
assert.equal(parseStudySplitTimeInput("ab:cd", anchor), null);
assert.equal(parseStudySplitTimeInput("", anchor), null);

console.log("studySplit/clockLabel.test.ts ok");
